import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma';
import { HttpError } from '../utils/http';
import { snakeKeys } from '../utils/serialize';
import { attachGuardProfiles } from '../utils/enrich';
import { ACTIVE_INTERVIEW_STATUSES, canAssociateRespondToInterview, canEmployerTransitionInterview, INTERVIEW_STATUSES, normalizeInterviewStatus, type InterviewStatus } from '../services/interviewWorkflow';

const createSchema = z.object({
  application_id: z.string().uuid().nullish(), job_id: z.string().uuid().nullish(), guard_user_id: z.string().uuid(), company_id: z.string().uuid(),
  request_type: z.enum(['Phone Call', 'Video Interview', 'Offline Interview']).default('Offline Interview'),
  preferred_date: z.coerce.date().nullish(), preferred_time: z.string().trim().max(30).nullish(), scheduled_at: z.coerce.date().nullish(), message: z.string().trim().max(2000).nullish(),
}).strict();
const updateSchema = z.object({
  preferred_date: z.coerce.date().nullish(), preferred_time: z.string().trim().max(30).nullish(), scheduled_at: z.coerce.date().nullish(), message: z.string().trim().max(2000).nullish(),
  status: z.enum(INTERVIEW_STATUSES).optional(), feedback: z.string().trim().max(4000).nullish(), outcome: z.enum(['selected', 'not_selected', 'on_hold', 'completed']).nullish(),
}).strict();

function assertTransition(currentRaw: string, next: InterviewStatus) {
  const current = normalizeInterviewStatus(currentRaw);
  if (!canEmployerTransitionInterview(currentRaw, next)) throw new HttpError(409, `Interview status cannot change from ${current} to ${next}.`);
}
const duplicateError = (cause: unknown) => cause instanceof Prisma.PrismaClientKnownRequestError && cause.code === 'P2002';

async function validateEmployerScope(employerUserId: string, data: z.infer<typeof createSchema>) {
  const company = await prisma.employerCompany.findFirst({ where: { id: data.company_id, employerUserId, accountStatus: 'active' }, select: { id: true, companyName: true } });
  if (!company) throw new HttpError(422, 'Select an active company from your employer account.');
  const guard = await prisma.user.findFirst({ where: { id: data.guard_user_id, role: 'guard', accountStatus: 'active' }, select: { id: true, fullName: true } });
  if (!guard) throw new HttpError(422, 'Select an active Associate account.');
  const job = data.job_id ? await prisma.jobPost.findFirst({ where: { id: data.job_id, companyId: company.id, employerUserId }, select: { id: true, title: true } }) : null;
  if (data.job_id && !job) throw new HttpError(422, 'Selected job does not belong to this company.');
  const application = data.application_id ? await prisma.jobApplication.findFirst({ where: { id: data.application_id, guardUserId: guard.id, companyId: company.id, employerUserId, ...(data.job_id ? { jobId: data.job_id } : {}) }, select: { id: true } }) : null;
  if (data.application_id && !application) throw new HttpError(422, 'Selected application does not match this company, Associate and job.');
  if (!application) {
    const [availability, activeAssignment] = await Promise.all([
      prisma.guardAvailability.findFirst({ where: { guardUserId: guard.id, active: true }, select: { id: true } }),
      prisma.jobApplication.findFirst({ where: { guardUserId: guard.id, status: { in: ['accepted', 'joined', 'hired', 'leave_requested'] } }, select: { id: true } }),
    ]);
    if (!availability || activeAssignment) throw new HttpError(409, 'This Associate is not currently discoverable for recruitment.');
  }
  return { company, guard, job };
}

export async function index(req: Request, res: Response) {
  const companyId = (req.managedCompanyId ?? req.query.company_id) as string | undefined;
  const guardUserId = req.query.guard_user_id as string | undefined;
  const jobId = req.query.job_id as string | undefined;
  if (companyId) {
    const company = await prisma.employerCompany.findFirst({ where: { id: companyId, employerUserId: req.user!.id }, select: { id: true } });
    if (!company) throw new HttpError(403, 'Company is outside your employer account.');
  }
  const rows = await prisma.interviewRequest.findMany({
    where: {
      employerUserId: req.user!.id,
      ...(companyId ? { companyId } : {}),
      ...(guardUserId ? { guardUserId } : {}),
      ...(jobId ? { jobId } : {}),
    },
    include: { job: { select: { id: true, title: true, guardType: true } }, auditEvents: { orderBy: { createdAt: 'desc' }, take: 50 } },
    orderBy: { createdAt: 'desc' },
  });
  const shaped = snakeKeys(rows) as Array<Record<string, unknown> & { guard_user_id?: string }>;
  return res.json(await attachGuardProfiles(shaped));
}

export async function store(req: Request, res: Response) {
  const data = createSchema.parse(req.body);
  if (req.managedCompanyId && data.company_id !== req.managedCompanyId) {
    throw new HttpError(403, 'Company is outside your assigned workspace.');
  }
  const scope = await validateEmployerScope(req.user!.id, data);
  const actorId = req.adminEmployerAccess?.actor_id ?? req.user!.id;
  try {
    const created = await prisma.$transaction(async tx => {
      const duplicate = await tx.interviewRequest.findFirst({ where: { employerUserId: req.user!.id, companyId: data.company_id, guardUserId: data.guard_user_id, jobId: data.job_id ?? null, status: { in: [...ACTIVE_INTERVIEW_STATUSES] } }, select: { id: true } });
      if (duplicate) throw new HttpError(409, 'An active interview request already exists for this Associate and job.');
      const row = await tx.interviewRequest.create({ data: {
        applicationId: data.application_id ?? null, jobId: data.job_id ?? null, guardUserId: data.guard_user_id, employerUserId: req.user!.id, companyId: data.company_id,
        requestType: data.request_type, preferredDate: data.preferred_date ?? null, preferredTime: data.preferred_time ?? null, scheduledAt: data.scheduled_at ?? null,
        message: data.message ?? null, status: 'pending', createdByUserId: actorId, updatedByUserId: actorId,
      } });
      await tx.interviewRequestAudit.create({ data: { interviewRequestId: row.id, actorUserId: actorId, action: 'requested', oldStatus: null, newStatus: 'pending', snapshot: JSON.stringify({ request_type: row.requestType, preferred_date: row.preferredDate, preferred_time: row.preferredTime, scheduled_at: row.scheduledAt, message: row.message }) } });
      await tx.notification.create({ data: { userId: data.guard_user_id, title: 'Interview request received', message: `${scope.company.companyName} requested an interview${scope.job ? ` for ${scope.job.title}` : ''}. Open My Applications to respond.`, type: 'interview_request' } });
      return row;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return res.status(201).json(snakeKeys(created));
  } catch (cause) {
    if (duplicateError(cause)) throw new HttpError(409, 'An active interview request already exists for this Associate and job.');
    throw cause;
  }
}

export async function update(req: Request, res: Response) {
  const row = await prisma.interviewRequest.findUnique({ where: { id: req.params.interviewRequest } });
  if (!row) throw new HttpError(404, 'Interview request not found.');
  if (row.employerUserId !== req.user!.id) throw new HttpError(403, 'Forbidden.');
  if (req.managedCompanyId && row.companyId !== req.managedCompanyId) throw new HttpError(403, 'Interview request is outside your assigned company.');
  const data = updateSchema.parse(req.body);
  const next = data.status ?? normalizeInterviewStatus(row.status);
  assertTransition(row.status, next);
  if (next === 'scheduled' && !(data.scheduled_at ?? row.scheduledAt ?? data.preferred_date ?? row.preferredDate)) throw new HttpError(422, 'Set an interview date/time before scheduling.');
  if ((data.feedback != null || data.outcome != null) && next !== 'completed') throw new HttpError(422, 'Feedback and outcome can only be recorded when completing an interview.');
  const actorId = req.adminEmployerAccess?.actor_id ?? req.user!.id;
  const action = next === 'scheduled' && normalizeInterviewStatus(row.status) === 'scheduled' ? 'rescheduled' : next === normalizeInterviewStatus(row.status) ? 'updated' : next;
  const updated = await prisma.$transaction(async tx => {
    const saved = await tx.interviewRequest.update({ where: { id: row.id }, data: {
      ...(data.preferred_date !== undefined ? { preferredDate: data.preferred_date } : {}), ...(data.preferred_time !== undefined ? { preferredTime: data.preferred_time } : {}),
      ...(data.scheduled_at !== undefined ? { scheduledAt: data.scheduled_at } : {}), ...(data.message !== undefined ? { message: data.message } : {}), status: next,
      ...(data.feedback !== undefined ? { feedback: data.feedback } : {}), ...(data.outcome !== undefined ? { outcome: data.outcome } : {}),
      cancelledAt: next === 'cancelled' ? new Date() : row.cancelledAt, completedAt: next === 'completed' ? new Date() : row.completedAt, updatedByUserId: actorId,
    } });
    await tx.interviewRequestAudit.create({ data: { interviewRequestId: row.id, actorUserId: actorId, action, oldStatus: normalizeInterviewStatus(row.status), newStatus: next, snapshot: JSON.stringify({ preferred_date: saved.preferredDate, preferred_time: saved.preferredTime, scheduled_at: saved.scheduledAt, message: saved.message, feedback: saved.feedback, outcome: saved.outcome }) } });
    await tx.notification.create({ data: { userId: row.guardUserId, title: `Interview ${action}`, message: `Your interview request is now ${next.replaceAll('_', ' ')}.${saved.scheduledAt ? ` Scheduled: ${saved.scheduledAt.toISOString()}` : ''}`, type: `interview_${action}` } });
    return saved;
  });
  return res.json(snakeKeys(updated));
}

export async function guardIndex(req: Request, res: Response) {
  const rows = await prisma.interviewRequest.findMany({
    where: { guardUserId: req.user!.id },
    include: { job: { select: { id: true, title: true, guardType: true, company: { select: { id: true, companyName: true } }, site: { select: { id: true, siteName: true, city: true } } } }, auditEvents: { orderBy: { createdAt: 'desc' }, take: 20 } },
    orderBy: { createdAt: 'desc' },
  });
  return res.json(snakeKeys(rows));
}

export async function guardRespond(req: Request, res: Response) {
  const { status, remarks } = z.object({ status: z.enum(['accepted', 'rejected']), remarks: z.string().trim().max(1000).nullish() }).strict().parse(req.body);
  const saved = await prisma.$transaction(async tx => {
    const row = await tx.interviewRequest.findUnique({ where: { id: req.params.interviewRequest } });
    if (!row) throw new HttpError(404, 'Interview request not found.');
    if (row.guardUserId !== req.user!.id) throw new HttpError(403, 'Forbidden.');
    if (!canAssociateRespondToInterview(row.status, status)) throw new HttpError(409, 'Only a pending interview request can be accepted or rejected.');
    const guardUpdate = await tx.interviewRequest.updateMany({
      where: { id: row.id, guardUserId: req.user!.id, status: { in: ['requested', 'pending'] } },
      data: { status, message: remarks || row.message, updatedByUserId: req.user!.id },
    });
    if (guardUpdate.count === 0) throw new HttpError(409, 'Only a pending interview request can be accepted or rejected.');
    const updated = await tx.interviewRequest.findUniqueOrThrow({ where: { id: row.id } });
    await tx.interviewRequestAudit.create({ data: { interviewRequestId: row.id, actorUserId: req.user!.id, action: status, oldStatus: 'pending', newStatus: status, snapshot: JSON.stringify({ remarks: remarks ?? null }) } });
    if (row.employerUserId) await tx.notification.create({ data: { userId: row.employerUserId, title: `Interview request ${status}`, message: `${req.user!.fullName} ${status} the interview request.`, type: `interview_${status}` } });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return res.json(snakeKeys(saved));
}
