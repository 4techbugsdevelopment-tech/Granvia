import { HIRED_APPLICATION_STATUSES } from '../services/jobOfferWorkflow';
import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../prisma';
import { HttpError } from '../utils/http';
import { snakeKeys, parseJsonField } from '../utils/serialize';
import { attachGuardProfiles } from '../utils/enrich';
import { storeFile, urlFor, removePrivateFile, IncomingFile } from '../utils/fileStorage';
import { validateUploadFile } from '../utils/validation';
import { requestBaseUrl } from '../utils/requestBaseUrl';
import { enforceJobCapacityForApplication } from '../services/jobCapacity';

// Guard-facing application controller.
// (employerIndex/updateStatus are wired when the employer/admin routes are ported.)

const applySchema = z.object({
  cover_note: z.string().nullish(),
});

function releaseFilesForResponse(row: Record<string, any>, req: Request) {
  const attachments = parseJsonField(row.release_attachments);
  row.release_attachments = Array.isArray(attachments) ? attachments.map(file => ({
    name: file.name, type: file.type, size: file.size,
    download_url: urlFor('application-releases', file.path, requestBaseUrl(req)),
  })) : [];
  return row;
}

const ACTIVE_ASSIGNMENT_STATUSES: string[] = [...HIRED_APPLICATION_STATUSES];
const ACTIVE_OFFER_STATUSES = ['accepted', 'joined', 'hired', 'confirmed'];

async function assertNoOtherActiveAssignment(guardUserId: string, jobId: string) {
  const [application, offer] = await Promise.all([
    prisma.jobApplication.findFirst({
      where: {
        guardUserId,
        jobId: { not: jobId },
        status: { in: ACTIVE_ASSIGNMENT_STATUSES },
      },
      include: { job: { select: { title: true } } },
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.jobOffer.findFirst({
      where: {
        guardUserId,
        jobId: { not: null },
        NOT: { jobId },
        status: { in: ACTIVE_OFFER_STATUSES },
      },
      include: { job: { select: { title: true } } },
      orderBy: { updatedAt: 'desc' },
    }),
  ]);
  const activeTitle = application?.job?.title ?? offer?.job?.title;
  if (application || offer) {
    throw new HttpError(422, `You already have an active job${activeTitle ? ` (${activeTitle})` : ''}. You are not eligible to apply for another job until the current assignment is closed.`);
  }
}

/** POST /guard/jobs/:job/apply */
export async function apply(req: Request, res: Response) {
  const job = await prisma.jobPost.findUnique({ where: { id: req.params.job } });
  if (!job) {
    throw new HttpError(404, 'Not found.');
  }

  if (job.status !== 'active') {
    throw new HttpError(422, 'This job is not currently accepting applications.');
  }

  if (!job.companyId || !job.siteId) {
    throw new HttpError(422, 'This job posting is missing company or site information.');
  }

  const data = applySchema.parse(req.body);
  const associateType = req.user!.profileType;
  if (!associateType) {
    throw new HttpError(422, 'Complete your associate type before applying for jobs.');
  }
  if (job.guardType !== associateType) {
    throw new HttpError(403, 'This job is for a different associate type.');
  }

  await assertNoOtherActiveAssignment(req.user!.id, job.id);

  const existing = await prisma.jobApplication.findFirst({ where: { jobId: job.id, guardUserId: req.user!.id } });
  if (existing) throw new HttpError(409, 'You have already applied for this job.');

  let application;
  try {
    application = await prisma.jobApplication.create({
      data: {
        jobId: job.id, guardUserId: req.user!.id, employerUserId: job.employerUserId,
        companyId: job.companyId, siteId: job.siteId, coverNote: data.cover_note ?? null,
        status: 'applied', appliedAt: new Date(),
      },
    });
  } catch (cause) {
    if (cause instanceof Prisma.PrismaClientKnownRequestError && cause.code === 'P2002') throw new HttpError(409, 'You have already applied for this job.');
    throw cause;
  }

  const associate = await prisma.guardProfile.findUnique({
    where: { userId: req.user!.id },
    select: { fullName: true, verificationStatus: true },
  });
  const associateName = associate?.fullName?.trim() || 'Associate Partner';
  const isVerified = associate?.verificationStatus === 'verified';

  const operationsScopes = await prisma.operationsAssignment.findMany({
    where: {
      employerUserId: job.employerUserId,
      status: 'active',
      AND: [
        { OR: [{ companyId: null }, { companyId: job.companyId }] },
        { OR: [{ siteId: null }, { siteId: job.siteId }] },
        { OR: [{ jobId: null }, { jobId: job.id }] },
      ],
    },
    select: { operationsUserId: true },
  });
  const superAdmins = await prisma.user.findMany({
    where: { role: 'super_admin', accountStatus: 'active' },
    select: { id: true },
  });
  // Application creation succeeds independently of notification delivery. A failed
  // notification must not turn a completed application into a misleading 500.
  try {
    const recipients = [...new Set([
      job.employerUserId,
      ...superAdmins.map((admin) => admin.id),
      ...operationsScopes.map((scope) => scope.operationsUserId),
    ].filter((userId): userId is string => Boolean(userId)))];
    if (recipients.length) {
      await prisma.notification.createMany({
        data: recipients.map((userId) => ({
          userId,
          title: 'New application',
          message: `${associateName} applied for ${job.title}.`,
          type: 'application',
        })),
      });
    }

    if (!isVerified) {
      const verificationRecipients = [...new Set([
        job.employerUserId,
        ...superAdmins.map((admin) => admin.id),
      ].filter((userId): userId is string => Boolean(userId)))];
      if (verificationRecipients.length) {
        await prisma.notification.createMany({
          data: verificationRecipients.map((userId) => ({
            userId,
            title: 'Unverified associate application',
            message: `${associateName} is not verified and has applied for ${job.title}. Please review the associate profile before proceeding.`,
            type: 'associate_verification',
          })),
        });
      }
      await prisma.notification.create({
        data: {
          userId: req.user!.id,
          title: 'Complete verification to continue',
          message: `You applied for ${job.title}. Complete your profile verification for further processing.`,
          type: 'associate_verification',
        },
      });
    }
  } catch (error) {
    // Keep the successful application response even if an ancillary notification fails.
    console.warn('Application notification delivery failed', error);
  }

  return res.status(201).json(snakeKeys(application));
}

/** GET /guard/applications */
export async function mine(req: Request, res: Response) {
  const applications = await prisma.jobApplication.findMany({
    where: { guardUserId: req.user!.id },
    include: {
      job: {
        include: {
          company: { select: { id: true, companyName: true, registeredAddress: true, billingAddress: true, city: true, state: true, pincode: true } },
          site: true,
        },
      },
    },
    orderBy: { appliedAt: 'desc' },
  });

  const rows = snakeKeys(applications) as Array<Record<string, any>>;
  for (const application of rows) {
    releaseFilesForResponse(application, req);
    if (!application.job) continue;
    application.job.required_skills = parseJsonField(application.job.required_skills);
    application.job.language_requirements = parseJsonField(application.job.language_requirements);
  }
  return res.json(rows);
}

/** GET /guard/applications/job-ids */
export async function myAppliedJobIds(req: Request, res: Response) {
  const rows = await prisma.jobApplication.findMany({
    where: { guardUserId: req.user!.id },
    select: { jobId: true },
  });

  return res.json(rows.map((r) => r.jobId));
}

// --- employer/admin-facing ------------------------------------------------

const updateStatusSchema = z.object({
  status: z.enum(['applied', 'shortlisted', 'selected', 'scheduled', 'hired', 'not_hired', 'rejected', 'offer_sent', 'accepted', 'joined']),
  remarks: z.string().nullish(),
});
const reasonSchema = z.object({ reason: z.string().trim().min(1).max(4000) });
const leaveDecisionSchema = z.object({
  decision: z.enum(['accepted', 'rejected']),
  reason: z.string().trim().min(1).max(4000),
});

const schedulingSchema = z.object({ remarks: z.string().trim().min(1).max(4000), scheduled_at: z.coerce.date() }).strict();

function interviewNotificationMessage(application: {
  job: {
    title: string;
    company: { companyName: string; registeredAddress: string | null; billingAddress: string | null } | null;
  };
}, remarks: string, scheduledAt: Date) {
  const company = application.job.company;
  const companyName = company?.companyName || 'Employer';
  const address = company?.registeredAddress || company?.billingAddress || 'Address not available';
  return [
    `Your interview for ${application.job.title} has been scheduled.`,
    `Employer: ${companyName}`,
    `Address: ${address}`,
    `Scheduled: ${scheduledAt.toISOString()}`,
    `Remarks: ${remarks}`,
  ].filter(Boolean).join('\n');
}

async function applicationWithScope(applicationId: string, user: NonNullable<Request['user']>, admin = false) {
  const application = await prisma.jobApplication.findUnique({
    where: { id: applicationId },
    include: {
      job: {
        select: {
          id: true,
          title: true,
          status: true,
          guardsRequired: true,
          employerUserId: true,
          salaryAmount: true,
          dutyHours: true,
          shiftType: true,
          startDate: true,
          company: { select: { companyName: true, registeredAddress: true, billingAddress: true } },
        },
      },
    },
  });
  if (!application) throw new HttpError(404, 'Application not found.');
  if (!admin && (user.role !== 'employer' || application.employerUserId !== user.id)) throw new HttpError(403, 'Forbidden.');
  return application;
}

async function notifyApplicationParties(application: { guardUserId: string; employerUserId: string | null; job: { title: string } }, title: string, message: string, type = 'application') {
  const recipients = [...new Set([application.guardUserId, application.employerUserId].filter(Boolean) as string[])];
  if (recipients.length) await prisma.notification.createMany({ data: recipients.map(userId => ({ userId, title, message, type })) });
}

async function notifyUsers(userIds: Array<string | null | undefined>, title: string, message: string, type = 'application') {
  const recipients = [...new Set(userIds.filter(Boolean) as string[])];
  if (recipients.length) await prisma.notification.createMany({ data: recipients.map((userId) => ({ userId, title, message, type })) });
}

async function attachAlreadyHiredStatus<T extends { id?: string; guard_user_id?: string | null }>(rows: T[]): Promise<(T & { associate_already_hired: boolean; hired_application_id: string | null })[]> {
  const guardIds = [...new Set(rows.map((row) => row.guard_user_id).filter(Boolean))] as string[];
  const hiredRows = guardIds.length
    ? await prisma.jobApplication.findMany({
        where: { guardUserId: { in: guardIds }, status: 'hired' },
        select: { id: true, guardUserId: true },
      })
    : [];
  const hiredByGuard = new Map(hiredRows.map((row) => [row.guardUserId, row.id]));
  return rows.map((row) => {
    const hiredApplicationId = row.guard_user_id ? hiredByGuard.get(row.guard_user_id) ?? null : null;
    return {
      ...row,
      associate_already_hired: Boolean(hiredApplicationId && hiredApplicationId !== row.id),
      hired_application_id: hiredApplicationId,
    };
  });
}

async function ensureHireProposalForApplication(tx: Prisma.TransactionClient, application: Awaited<ReturnType<typeof applicationWithScope>>) {
  const existing = await tx.jobOffer.findFirst({
    where: { applicationId: application.id, status: 'sent' },
    select: { id: true },
  });
  if (existing) return existing;
  return tx.jobOffer.create({
    data: {
      applicationId: application.id,
      jobId: application.jobId,
      guardUserId: application.guardUserId,
      employerUserId: application.employerUserId,
      companyId: application.companyId,
      siteId: application.siteId,
      offeredSalary: application.job.salaryAmount,
      dutyHours: application.job.dutyHours,
      shiftType: application.job.shiftType,
      startDate: application.job.startDate,
      termsSummary: `Hire proposal for ${application.job.title}`,
      status: 'sent',
    } as never,
  });
}

/** GET /employer/applications */
export async function employerIndex(req: Request, res: Response) {
  const companyId = req.query.company_id as string | undefined;
  const jobId = req.query.job_id as string | undefined;

  const applications = await prisma.jobApplication.findMany({
    where: {
      employerUserId: req.user!.id,
      ...(companyId ? { companyId } : {}),
      ...(jobId ? { jobId } : {}),
    },
    include: {
      job: {
        select: {
          id: true,
          title: true,
          salaryAmount: true,
          dutyHours: true,
          shiftType: true,
          startDate: true,
        },
      },
    },
    orderBy: { appliedAt: 'desc' },
  });

  const rows = snakeKeys(applications) as Array<Record<string, unknown> & { guard_user_id?: string }>;
  rows.forEach(row => releaseFilesForResponse(row, req));
  return res.json(await attachGuardProfiles(await attachAlreadyHiredStatus(rows)));
}

async function hiredApplicationForGuard(applicationId: string, guardUserId: string) {
  const application = await prisma.jobApplication.findUnique({
    where: { id: applicationId },
    include: { job: { select: { id: true, title: true } } },
  });
  if (!application || application.guardUserId !== guardUserId) throw new HttpError(404, 'Hired application not found.');
  if (application.status !== 'hired') throw new HttpError(422, 'Only a hired job can be left.');
  return application;
}

/** POST /guard/applications/:application/leave-request */
export async function requestLeave(req: Request, res: Response) {
  const data = reasonSchema.parse(req.body);
  const application = await hiredApplicationForGuard(req.params.application, req.user!.id);
  const profile = await prisma.guardProfile.findUnique({ where: { userId: req.user!.id }, select: { fullName: true } });
  const name = profile?.fullName || 'Associate Partner';

  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.jobApplication.update({
      where: { id: application.id },
      data: { status: 'leave_requested', notes: data.reason, reviewedAt: new Date(), reviewedBy: req.user!.id },
    });
    await tx.applicationStatusLog.create({
      data: { applicationId: application.id, changedBy: req.user!.id, oldStatus: application.status, newStatus: 'leave_requested', remarks: data.reason },
    });
    return next;
  });

  await notifyUsers(
    [application.employerUserId],
    'Associate leave request',
    `${name} requested to leave ${application.job.title}. Reason: ${data.reason}`,
    'job_leave_request',
  );
  return res.json(snakeKeys(updated));
}

/** POST /employer/applications/:application/leave-decision */
export async function decideLeaveRequest(req: Request, res: Response) {
  const application = await applicationWithScope(req.params.application, req.user!);
  if (application.status !== 'leave_requested') throw new HttpError(422, 'This application does not have a pending leave request.');
  const data = leaveDecisionSchema.parse(req.body);
  const nextStatus = data.decision === 'accepted' ? 'completed' : 'hired';

  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.jobApplication.update({
      where: { id: application.id },
      data: { status: nextStatus, notes: data.reason, reviewedAt: new Date(), reviewedBy: req.user!.id },
    });
    await tx.applicationStatusLog.create({
      data: {
        applicationId: application.id,
        changedBy: req.user!.id,
        oldStatus: application.status,
        newStatus: nextStatus,
        remarks: data.reason,
      },
    });
    if (data.decision === 'accepted') {
      await tx.jobOffer.updateMany({
        where: { applicationId: application.id, status: { in: ACTIVE_OFFER_STATUSES } },
        data: { status: 'completed' },
      });
    }
    return next;
  });

  await notifyUsers(
    [application.guardUserId],
    data.decision === 'accepted' ? 'Leave request accepted' : 'Leave request rejected',
    data.decision === 'accepted'
      ? `Your request to leave ${application.job.title} was accepted. Reason: ${data.reason}`
      : `Your request to leave ${application.job.title} was rejected. Reason: ${data.reason}`,
    data.decision === 'accepted' ? 'job_leave_accepted' : 'job_leave_rejected',
  );
  return res.json({ ...snakeKeys(updated), reinitiate_available: data.decision === 'accepted', job_id: application.jobId });
}

/** POST /employer/applications/:application/release */
export async function releaseAssociate(req: Request, res: Response) {
  const application = await applicationWithScope(req.params.application, req.user!);
  if (application.status !== 'hired') throw new HttpError(422, 'Only a hired associate can be released.');
  const data = reasonSchema.parse(req.body);

  const files = (req.files as IncomingFile[] | undefined) ?? [];
  for (const file of files) {
    const errors = validateUploadFile(file, {
      allowedMime: ['application/pdf', file.mimetype.startsWith('image/') ? file.mimetype : 'application/pdf'],
      allowedExtensions: ['pdf', 'jpg', 'jpeg', 'jfif', 'png', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'heic', 'heif', 'avif', 'svg', 'ico'],
      maxBytes: 10 * 1024 * 1024,
    });
    if (errors.length) throw new HttpError(422, errors[0]);
  }
  const attachments: Array<{ path: string; name: string; type: string; size: number }> = [];
  let updated;
  try {
    for (const file of files) {
      const stored = storeFile('application-releases', application.id, file);
      attachments.push({ path: stored.path, name: file.originalname, type: file.mimetype, size: file.size });
    }
    updated = await prisma.$transaction(async (tx) => {
      const next = await tx.jobApplication.update({
        where: { id: application.id },
        data: { status: 'released', releaseAttachments: JSON.stringify(attachments), notes: data.reason, reviewedAt: new Date(), reviewedBy: req.user!.id },
      });
      await tx.applicationStatusLog.create({
        data: { applicationId: application.id, changedBy: req.user!.id, oldStatus: application.status, newStatus: 'released', remarks: data.reason },
      });
      await tx.jobOffer.updateMany({
        where: { applicationId: application.id, status: { in: ACTIVE_OFFER_STATUSES } },
        data: { status: 'released' },
      });
      return next;
    });
  } catch (error) {
    for (const file of attachments) removePrivateFile(file.path);
    throw error;
  }

  await notifyUsers(
    [application.guardUserId],
    'Released from job',
    `You have been released from ${application.job.title}. Reason: ${data.reason}${attachments.length ? ' Documents are available in My Applications.' : ''}`,
    'job_released',
  );
  return res.json({ ...releaseFilesForResponse(snakeKeys(updated) as Record<string, any>, req), reinitiate_available: true, job_id: application.jobId });
}

/** PATCH /employer/applications/:application/status */
export async function updateStatus(req: Request, res: Response) {
  const application = await applicationWithScope(req.params.application, req.user!);

  const data = updateStatusSchema.parse(req.body);
  const oldStatus = application.status;
  if (['accepted', 'joined'].includes(data.status) && !ACTIVE_ASSIGNMENT_STATUSES.includes(oldStatus)) {
    throw new HttpError(422, 'The associate must accept the hiring proposal before onboarding.');
  }
  if (data.status === 'hired' && ACTIVE_ASSIGNMENT_STATUSES.includes(oldStatus)) {
    throw new HttpError(422, 'This associate is already hired.');
  }
  const nextStatus = data.status === 'hired' ? 'offer_sent' : data.status;
  if (ACTIVE_ASSIGNMENT_STATUSES.includes(nextStatus) && !ACTIVE_ASSIGNMENT_STATUSES.includes(oldStatus)) {
    await assertNoOtherActiveAssignment(application.guardUserId, application.jobId);
  }

  const updated = await prisma.$transaction(async (tx) => {
    await enforceJobCapacityForApplication(tx, application, nextStatus);
    const next = await tx.jobApplication.update({
      where: { id: application.id },
      data: {
        status: nextStatus,
        notes: data.remarks ?? application.notes,
        reviewedAt: new Date(),
        reviewedBy: req.managedCompanyActorId ?? req.user!.id,
      },
    });
    await tx.applicationStatusLog.create({
      data: {
        applicationId: application.id,
        changedBy: req.managedCompanyActorId ?? req.user!.id,
        oldStatus,
        newStatus: nextStatus,
        remarks: data.remarks ?? null,
      },
    });
    if (data.status === 'hired') {
      await ensureHireProposalForApplication(tx, application);
    }
    return next;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

  if (data.status === 'hired' || data.status === 'not_hired') {
    const profile = await prisma.guardProfile.findUnique({ where: { userId: application.guardUserId }, select: { fullName: true, verificationStatus: true } });
    const name = profile?.fullName || 'Associate Partner';
    await notifyApplicationParties(
      application,
      data.status === 'hired' ? 'Hire proposal sent' : 'Interview outcome updated',
      data.status === 'hired'
        ? `${name} has received a hire proposal for ${application.job.title}. The associate must accept it before final hiring. Verification status: ${profile?.verificationStatus ?? 'pending'}.`
        : `${name} was not selected for ${application.job.title}.`,
      data.status === 'hired' ? 'job_offer' : 'application',
    );
  } else if (data.status !== 'applied') {
    await notifyApplicationParties(application, 'Application updated', `Your application for ${application.job.title} is now ${data.status.replaceAll('_', ' ')}.${data.remarks ? ` Remarks: ${data.remarks}` : ''}`);
  }

  return res.json(snakeKeys(updated));
}

/** GET /admin/jobs/:job/applications */
export async function adminJobApplications(req: Request, res: Response) {
  const rows = await prisma.jobApplication.findMany({
    where: { jobId: req.params.job },
    include: { job: { select: { id: true, title: true, salaryAmount: true, dutyHours: true, shiftType: true, startDate: true } } },
    orderBy: { appliedAt: 'desc' },
  });
  const shaped = snakeKeys(rows) as Array<Record<string, unknown> & { guard_user_id?: string }>;
  return res.json(await attachGuardProfiles(await attachAlreadyHiredStatus(shaped)));
}

/** PATCH /admin/applications/:application/status */
export async function adminUpdateStatus(req: Request, res: Response) {
  const application = await applicationWithScope(req.params.application, req.user!, true);
  const data = updateStatusSchema.parse(req.body);
  const oldStatus = application.status;
  if (['accepted', 'joined'].includes(data.status) && !ACTIVE_ASSIGNMENT_STATUSES.includes(oldStatus)) {
    throw new HttpError(422, 'The associate must accept the hiring proposal before onboarding.');
  }
  if (data.status === 'hired' && ACTIVE_ASSIGNMENT_STATUSES.includes(oldStatus)) {
    throw new HttpError(422, 'This associate is already hired.');
  }
  const nextStatus = data.status === 'hired' ? 'offer_sent' : data.status;
  if (ACTIVE_ASSIGNMENT_STATUSES.includes(nextStatus) && !ACTIVE_ASSIGNMENT_STATUSES.includes(oldStatus)) {
    await assertNoOtherActiveAssignment(application.guardUserId, application.jobId);
  }
  const updated = await prisma.$transaction(async (tx) => {
    await enforceJobCapacityForApplication(tx, application, nextStatus);
    const next = await tx.jobApplication.update({ where: { id: application.id }, data: { status: nextStatus, notes: data.remarks ?? application.notes, reviewedAt: new Date(), reviewedBy: req.user!.id } });
    await tx.applicationStatusLog.create({ data: { applicationId: application.id, changedBy: req.user!.id, oldStatus, newStatus: nextStatus, remarks: data.remarks ?? null } });
    if (data.status === 'hired') {
      await ensureHireProposalForApplication(tx, application);
    }
    return next;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  if (data.status === 'hired' || data.status === 'not_hired') {
    const profile = await prisma.guardProfile.findUnique({ where: { userId: application.guardUserId }, select: { fullName: true, verificationStatus: true } });
    const name = profile?.fullName || 'Associate Partner';
    await notifyApplicationParties(application, data.status === 'hired' ? 'Hire proposal sent' : 'Interview outcome updated', data.status === 'hired' ? `${name} has received a hire proposal for ${application.job.title}. The associate must accept it before final hiring. Verification status: ${profile?.verificationStatus ?? 'pending'}.` : `${name} was not selected for ${application.job.title}.`, data.status === 'hired' ? 'job_offer' : 'application');
  } else if (data.status !== 'applied') {
    await notifyApplicationParties(application, 'Application updated', `Your application for ${application.job.title} is now ${data.status.replaceAll('_', ' ')}.${data.remarks ? ` Remarks: ${data.remarks}` : ''}`);
  }
  return res.json(snakeKeys(updated));
}

/** POST /employer|admin/applications/:application/schedule-interview */
export async function scheduleInterview(req: Request, res: Response) {
  const admin = req.user!.role === 'super_admin';
  const application = await applicationWithScope(req.params.application, req.user!, admin);
  const data = schedulingSchema.parse(req.body);
  const actorId = req.managedCompanyActorId ?? req.user!.id;
  const updated = await prisma.$transaction(async tx => {
    const next = await tx.jobApplication.update({ where: { id: application.id }, data: { status: 'scheduled', notes: data.remarks, reviewedAt: new Date(), reviewedBy: actorId } });
    await tx.applicationStatusLog.create({ data: { applicationId: application.id, changedBy: actorId, oldStatus: application.status, newStatus: 'scheduled', remarks: data.remarks } });
    const existing = await tx.interviewRequest.findFirst({ where: { employerUserId: application.employerUserId, companyId: application.companyId, guardUserId: application.guardUserId, jobId: application.jobId, status: { in: ['requested', 'pending', 'accepted', 'scheduled'] } }, orderBy: { createdAt: 'desc' } });
    const interview = existing
      ? await tx.interviewRequest.update({ where: { id: existing.id }, data: { applicationId: application.id, scheduledAt: data.scheduled_at, message: data.remarks, status: 'scheduled', updatedByUserId: actorId } })
      : await tx.interviewRequest.create({ data: { applicationId: application.id, jobId: application.jobId, guardUserId: application.guardUserId, employerUserId: application.employerUserId, companyId: application.companyId, requestType: 'Offline Interview', scheduledAt: data.scheduled_at, message: data.remarks, status: 'scheduled', createdByUserId: actorId, updatedByUserId: actorId } });
    await tx.interviewRequestAudit.create({ data: { interviewRequestId: interview.id, actorUserId: actorId, action: existing?.status === 'scheduled' ? 'rescheduled' : 'scheduled', oldStatus: existing?.status ?? null, newStatus: 'scheduled', snapshot: JSON.stringify({ application_id: application.id, scheduled_at: data.scheduled_at, remarks: data.remarks }) } });
    return next;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  await notifyApplicationParties(application, 'Interview scheduled', interviewNotificationMessage(application, data.remarks, data.scheduled_at), 'interview_scheduled');
  return res.json(snakeKeys(updated));
}
