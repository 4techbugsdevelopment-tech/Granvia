import { HIRED_APPLICATION_STATUSES } from '../services/jobOfferWorkflow';
import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../prisma';
import { snakeKeys, parseJsonField } from '../utils/serialize';
import { attachAttendanceAllocations, attachGuardProfiles } from '../utils/enrich';
import { autoCheckoutExpiredAttendance } from '../services/attendanceAutoCheckout';
import { buildAdminAttendanceWhere } from '../utils/queryFilters';
import { readInChunks, reportDateRange, reportQuerySchema } from '../reporting/query';

// Platform-wide admin views for the Super Admin panel:
//   GET /admin/attendance            — all attendance + today stats
//   GET /admin/hiring                — recruitment funnel + recent hires
//   GET /admin/reports/analytics     — area availability, language, commission

const HIRED_STATUSES: string[] = [...HIRED_APPLICATION_STATUSES];
const COMMISSION_RATE = 0.1;
const hiringQuerySchema = reportQuerySchema
  .omit({ job_id: true })
  .extend({ status: z.string().trim().min(1).max(50).optional() })
  .strict();

function todayDateOnly(): Date {
  const indiaNow = new Date(Date.now() + 330 * 60_000);
  const iso = indiaNow.toISOString().slice(0, 10);
  return new Date(`${iso}T00:00:00.000Z`);
}

const jobInclude = {
  job: {
    select: {
      id: true,
      title: true,
      category: true,
      guardType: true,
      shiftType: true,
      dutyHours: true,
      startDate: true,
      site: { select: { id: true, siteName: true, city: true, latitude: true, longitude: true } },
      company: { select: { id: true, companyName: true } },
    },
  },
} as const;

function isMissingMigrationError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && ['P2021', 'P2022'].includes(error.code);
}

function optionalDelegate<T>(delegate: T | undefined): T | null {
  return delegate ?? null;
}

/** GET /admin/attendance */
export async function attendance(req: Request, res: Response) {
  await autoCheckoutExpiredAttendance();
  const today = todayDateOnly();
  const where = buildAdminAttendanceWhere(req.query);

  const [records, checkedInToday, activeToday, verified, pending] = await Promise.all([
    prisma.attendanceRecord.findMany({
      where,
      include: jobInclude,
      orderBy: [{ attendanceDate: 'desc' }, { inTime: 'desc' }],
      take: 200,
    }),
    prisma.attendanceRecord.count({ where: { attendanceDate: today } }),
    prisma.attendanceRecord.count({ where: { attendanceDate: today, outTime: null } }),
    prisma.attendanceRecord.count({ where: { status: { in: ['approved', 'verified'] } } }),
    prisma.attendanceRecord.count({ where: { status: 'pending_verification' } }),
  ]);

  const rows = snakeKeys(records) as Array<Record<string, unknown> & { guard_user_id?: string }>;
  const enriched = await attachGuardProfiles(rows);
  const allocated = await attachAttendanceAllocations(enriched);
  const recordIds = records.map((record) => record.id);
  const warnings: string[] = [];
  let payments: Array<{ id: string; attendanceId: string | null; amount: Prisma.Decimal; paymentStatus: string; paymentDate: Date | null }> = [];
  if (recordIds.length) {
    try {
      payments = await prisma.payment.findMany({
        where: { attendanceId: { in: recordIds } } as never,
        select: { id: true, attendanceId: true, amount: true, paymentStatus: true, paymentDate: true },
      });
    } catch (error) {
      if (!isMissingMigrationError(error)) throw error;
      console.warn('[admin/attendance] settlement data unavailable; payment migration is not applied', error);
      warnings.push('Attendance settlement data is unavailable because the server database is missing the latest payment update.');
    }
  }
  const paymentsByAttendance = new Map(payments.map((payment) => [payment.attendanceId, payment]));
  const exceptionRequestDelegate = optionalDelegate((prisma as unknown as { attendanceExceptionRequest?: typeof prisma.attendanceExceptionRequest }).attendanceExceptionRequest);
  let exceptionRequests: Awaited<ReturnType<typeof prisma.attendanceExceptionRequest.findMany>> = [];
  if (!exceptionRequestDelegate) {
    warnings.push('Attendance exception requests are unavailable because the server is missing the latest attendance exception update.');
  } else {
    try {
      exceptionRequests = await exceptionRequestDelegate.findMany({
        orderBy: { createdAt: 'desc' },
        take: 200,
        include: { job: { select: { id: true, title: true, site: { select: { id: true, siteName: true, latitude: true, longitude: true } }, company: { select: { id: true, companyName: true } } } } },
      });
    } catch (error) {
      if (!isMissingMigrationError(error)) throw error;
      console.warn('[admin/attendance] exception requests unavailable; attendance exception migration is not applied', error);
      warnings.push('Attendance exception requests are unavailable because the server database is missing the latest attendance exception update.');
    }
  }
  const requestIds = exceptionRequests.map((request) => request.id);
  const auditEventDelegate = optionalDelegate((prisma as unknown as { attendanceAuditEvent?: typeof prisma.attendanceAuditEvent }).attendanceAuditEvent);
  let auditEvents: Awaited<ReturnType<typeof prisma.attendanceAuditEvent.findMany>> = [];
  if (!auditEventDelegate) {
    warnings.push('Attendance audit events are unavailable because the server is missing the latest attendance audit update.');
  } else if (recordIds.length || requestIds.length) {
    try {
      auditEvents = await auditEventDelegate.findMany({
        where: {
          OR: [
            ...(recordIds.length ? [{ attendanceRecordId: { in: recordIds } }] : []),
            ...(requestIds.length ? [{ exceptionRequestId: { in: requestIds } }] : []),
          ],
        },
        orderBy: { eventAt: 'asc' },
      });
    } catch (error) {
      if (!isMissingMigrationError(error)) throw error;
      console.warn('[admin/attendance] audit events unavailable; attendance audit migration is not applied', error);
      warnings.push('Attendance audit events are unavailable because the server database is missing the latest attendance audit update.');
    }
  }
  const actorIds = [...new Set(auditEvents.map((event) => event.actorUserId).filter(Boolean) as string[])];
  const actors = actorIds.length
    ? await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, email: true, role: true } })
    : [];
  const actorById = new Map(actors.map((actor) => [actor.id, actor]));
  const auditsByRecord = new Map<string, Array<Record<string, unknown>>>();
  const auditsByRequest = new Map<string, Array<Record<string, unknown>>>();
  for (const event of auditEvents) {
    const shaped = { ...snakeKeys(event), actor: event.actorUserId ? actorById.get(event.actorUserId) ?? null : null } as Record<string, unknown>;
    if (event.attendanceRecordId) auditsByRecord.set(event.attendanceRecordId, [...(auditsByRecord.get(event.attendanceRecordId) ?? []), shaped]);
    if (event.exceptionRequestId) auditsByRequest.set(event.exceptionRequestId, [...(auditsByRequest.get(event.exceptionRequestId) ?? []), shaped]);
  }
  const requestRows = snakeKeys(exceptionRequests) as Array<Record<string, unknown> & { guard_user_id?: string; id: string }>;
  const enrichedRequests = await attachGuardProfiles(requestRows);

  return res.json({
    stats: {
      checked_in_today: checkedInToday,
      active: activeToday,
      verified,
      pending,
    },
    warnings,
    records: allocated.map((record) => ({
      ...record,
      audit_events: auditsByRecord.get(record.id as string) ?? [],
      settlement: paymentsByAttendance.get(record.id as string)
        ? snakeKeys(paymentsByAttendance.get(record.id as string)!)
        : null,
    })),
    attendance_requests: enrichedRequests.map((request) => ({
      ...request,
      audit_events: auditsByRequest.get(request.id as string) ?? [],
    })),
  });
}

/** Complete ownership choices for the filterable hiring observation. */
export async function hiringOptions(_req: Request, res: Response) {
  const [employers, companies, sites] = await Promise.all([
    prisma.user.findMany({
      where: { role: 'employer' },
      select: { id: true, fullName: true, email: true, accountStatus: true },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    }),
    prisma.employerCompany.findMany({
      select: { id: true, employerUserId: true, companyName: true, accountStatus: true },
      orderBy: [{ companyName: 'asc' }, { id: 'asc' }],
    }),
    prisma.companySite.findMany({
      select: { id: true, companyId: true, siteName: true, status: true },
      orderBy: [{ siteName: 'asc' }, { id: 'asc' }],
    }),
  ]);

  return res.json({
    employers: employers.map(row => ({
      id: row.id,
      label: row.email ? `${row.fullName} - ${row.email}` : row.fullName,
      status: row.accountStatus,
    })),
    companies: companies.map(row => ({
      id: row.id,
      employer_id: row.employerUserId,
      label: row.companyName,
      status: row.accountStatus,
    })),
    sites: sites.map(row => ({
      id: row.id,
      company_id: row.companyId,
      label: row.siteName,
      status: row.status,
    })),
  });
}

type HiringApplication = {
  id: string;
  jobId: string;
  guardUserId: string;
  employerUserId: string | null;
  companyId: string | null;
  siteId: string | null;
  status: string;
  appliedAt: Date;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  job: { id: string; title: string; employerUserId: string; companyId: string | null; siteId: string | null };
};

type HiringObservation = {
  application: HiringApplication;
  employerId: string | null;
  companyId: string | null;
  siteId: string | null;
  hiredAt: Date;
  dateSource: 'recorded' | 'inferred';
};

function hiringScopeWhere(query: z.infer<typeof hiringQuerySchema>): Prisma.JobApplicationWhereInput {
  const AND: Prisma.JobApplicationWhereInput[] = [];
  if (query.employer_id) {
    AND.push({ OR: [{ employerUserId: query.employer_id }, { employerUserId: null, job: { employerUserId: query.employer_id } }] });
  }
  if (query.company_id) {
    AND.push({ OR: [{ companyId: query.company_id }, { companyId: null, job: { companyId: query.company_id } }] });
  }
  if (query.site_id) {
    AND.push({ OR: [{ siteId: query.site_id }, { siteId: null, job: { siteId: query.site_id } }] });
  }
  return AND.length ? { AND } : {};
}

/** Filterable current and historical hiring observation. */
export async function hiring(req: Request, res: Response) {
  const query = hiringQuerySchema.parse(req.query);
  const dateRange = reportDateRange(query, 'timestamp');
  const applications = await prisma.jobApplication.findMany({
    where: hiringScopeWhere(query),
    select: {
      id: true,
      jobId: true,
      guardUserId: true,
      employerUserId: true,
      companyId: true,
      siteId: true,
      status: true,
      appliedAt: true,
      reviewedAt: true,
      createdAt: true,
      updatedAt: true,
      job: { select: { id: true, title: true, employerUserId: true, companyId: true, siteId: true } },
    },
  }) as HiringApplication[];

  const statusLogs = await readInChunks(
    applications.map(application => application.id),
    batch => prisma.applicationStatusLog.findMany({
      where: { applicationId: { in: batch }, newStatus: 'hired', oldStatus: { not: 'leave_requested' } },
      select: { applicationId: true, createdAt: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
  );
  const firstHireByApplication = new Map<string, Date>();
  for (const event of statusLogs) {
    if (!firstHireByApplication.has(event.applicationId)) firstHireByApplication.set(event.applicationId, event.createdAt);
  }

  const from = dateRange.gte?.getTime();
  const through = dateRange.lt?.getTime();
  const observations: HiringObservation[] = applications.flatMap(application => {
    const recordedAt = firstHireByApplication.get(application.id);
    if (!recordedAt && !HIRED_STATUSES.includes(application.status)) return [];
    const hiredAt = recordedAt ?? application.reviewedAt ?? application.updatedAt ?? application.createdAt;
    const time = hiredAt.getTime();
    if (from !== undefined && time < from) return [];
    if (through !== undefined && time >= through) return [];
    if (query.status && application.status !== query.status) return [];
    return [{
      application,
      employerId: application.employerUserId ?? application.job.employerUserId ?? null,
      companyId: application.companyId ?? application.job.companyId ?? null,
      siteId: application.siteId ?? application.job.siteId ?? null,
      hiredAt,
      dateSource: recordedAt ? 'recorded' as const : 'inferred' as const,
    }];
  }).sort((left, right) => right.hiredAt.getTime() - left.hiredAt.getTime() || left.application.id.localeCompare(right.application.id));

  const employerIds = [...new Set(observations.map(row => row.employerId).filter((id): id is string => Boolean(id)))];
  const companyIds = [...new Set(observations.map(row => row.companyId).filter((id): id is string => Boolean(id)))];
  const siteIds = [...new Set(observations.map(row => row.siteId).filter((id): id is string => Boolean(id)))];
  const [employers, companies, sites] = await Promise.all([
    readInChunks(employerIds, batch => prisma.user.findMany({ where: { id: { in: batch } }, select: { id: true, fullName: true, email: true } })),
    readInChunks(companyIds, batch => prisma.employerCompany.findMany({ where: { id: { in: batch } }, select: { id: true, companyName: true } })),
    readInChunks(siteIds, batch => prisma.companySite.findMany({ where: { id: { in: batch } }, select: { id: true, siteName: true } })),
  ]);
  const employerById = new Map(employers.map(row => [row.id, row]));
  const companyById = new Map(companies.map(row => [row.id, row.companyName]));
  const siteById = new Map(sites.map(row => [row.id, row.siteName]));
  const statusCounts: Record<string, number> = {};
  const breakdown = new Map<string, {
    employer_id: string | null;
    employer: string;
    company_id: string | null;
    company: string;
    site_id: string | null;
    site: string;
    hiring_count: number;
    associate_ids: Set<string>;
  }>();
  for (const row of observations) {
    statusCounts[row.application.status] = (statusCounts[row.application.status] ?? 0) + 1;
    const key = `${row.employerId ?? ''}|${row.companyId ?? ''}|${row.siteId ?? ''}`;
    const employer = row.employerId ? employerById.get(row.employerId) : null;
    const current = breakdown.get(key) ?? {
      employer_id: row.employerId,
      employer: employer?.fullName ?? 'Unknown employer',
      company_id: row.companyId,
      company: row.companyId ? companyById.get(row.companyId) ?? 'Unknown company' : 'No company recorded',
      site_id: row.siteId,
      site: row.siteId ? siteById.get(row.siteId) ?? 'Unknown site' : 'No site recorded',
      hiring_count: 0,
      associate_ids: new Set<string>(),
    };
    current.hiring_count += 1;
    current.associate_ids.add(row.application.guardUserId);
    breakdown.set(key, current);
  }

  const skip = (query.page - 1) * query.page_size;
  const page = observations.slice(skip, skip + query.page_size);
  const guardIds = [...new Set(page.map(row => row.application.guardUserId))];
  const [guardUsers, guardProfiles] = await Promise.all([
    readInChunks(guardIds, batch => prisma.user.findMany({ where: { id: { in: batch } }, select: { id: true, fullName: true } })),
    readInChunks(guardIds, batch => prisma.guardProfile.findMany({ where: { userId: { in: batch } }, select: { userId: true, fullName: true } })),
  ]);
  const guardNameById = new Map(guardUsers.map(row => [row.id, row.fullName]));
  for (const profile of guardProfiles) if (profile.fullName) guardNameById.set(profile.userId, profile.fullName);

  const total = observations.length;
  const inferredDates = observations.filter(row => row.dateSource === 'inferred').length;
  return res.json({
    summary: {
      total_hirings: total,
      associates: new Set(observations.map(row => row.application.guardUserId)).size,
      employers: employerIds.length,
      companies: companyIds.length,
      sites: siteIds.length,
      recorded_hire_dates: total - inferredDates,
      inferred_hire_dates: inferredDates,
    },
    status_counts: statusCounts,
    warnings: inferredDates ? [{
      code: 'inferred_hire_dates',
      message: `${inferredDates} legacy active hiring record${inferredDates === 1 ? '' : 's'} did not have a recorded Hired transition. Its review or update time is shown as an inferred hire date.`,
    }] : [],
    breakdown: [...breakdown.values()]
      .map(row => ({ ...row, associates: row.associate_ids.size, associate_ids: undefined }))
      .sort((left, right) => right.hiring_count - left.hiring_count || left.employer.localeCompare(right.employer) || left.company.localeCompare(right.company) || left.site.localeCompare(right.site)),
    hires: page.map(row => {
      const employer = row.employerId ? employerById.get(row.employerId) : null;
      return {
        application_id: row.application.id,
        associate_id: row.application.guardUserId,
        associate: guardNameById.get(row.application.guardUserId) ?? 'Unknown associate',
        employer_id: row.employerId,
        employer: employer?.fullName ?? 'Unknown employer',
        employer_email: employer?.email ?? null,
        company_id: row.companyId,
        company: row.companyId ? companyById.get(row.companyId) ?? 'Unknown company' : 'No company recorded',
        site_id: row.siteId,
        site: row.siteId ? siteById.get(row.siteId) ?? 'Unknown site' : 'No site recorded',
        job_id: row.application.jobId,
        job: row.application.job.title,
        applied_at: row.application.appliedAt,
        hired_at: row.hiredAt,
        hire_date_source: row.dateSource,
        status: row.application.status,
      };
    }),
    pagination: {
      page: query.page,
      page_size: query.page_size,
      total,
      total_pages: Math.ceil(total / query.page_size),
    },
    timezone: 'Asia/Kolkata',
  });
}

/** GET /admin/reports/analytics */
export async function analytics(_req: Request, res: Response) {
  const guards = await prisma.guardProfile.findMany({
    select: { userId: true, city: true, languages: true },
  });

  const hiredRows = await prisma.jobApplication.findMany({
    where: { status: { in: HIRED_STATUSES } },
    select: { guardUserId: true },
  });
  const hiredIds = new Set(hiredRows.map((r) => r.guardUserId));

  const byArea = new Map<string, { available: number; deployed: number; english: number }>();
  for (const g of guards) {
    const area = g.city?.trim() || 'Unspecified';
    const entry = byArea.get(area) ?? { available: 0, deployed: 0, english: 0 };
    if (hiredIds.has(g.userId)) entry.deployed += 1;
    else entry.available += 1;
    const langs = parseJsonField(g.languages) as unknown;
    const langList = Array.isArray(langs) ? langs.map((l) => String(l).toLowerCase()) : [];
    if (langList.includes('english')) entry.english += 1;
    byArea.set(area, entry);
  }

  const area_availability = [...byArea.entries()]
    .map(([area, v]) => ({
      area,
      available: v.available,
      deployed: v.deployed,
      total: v.available + v.deployed,
      languages: { English: v.english },
    }))
    .sort((a, b) => b.total - a.total);

  const total_english = area_availability.reduce((s, a) => s + a.languages.English, 0);

  // Commission by month (last 6 months) from completed payments, platform-wide.
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5, 1);
  sixMonthsAgo.setHours(0, 0, 0, 0);

  const payments = await prisma.payment.findMany({
    where: { paymentStatus: 'completed', paymentDate: { gte: sixMonthsAgo } },
    select: { amount: true, paymentDate: true },
  });

  const monthOrder: string[] = [];
  const byMonth = new Map<string, number>();
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i, 1);
    const key = d.toLocaleString('en-US', { month: 'short' });
    monthOrder.push(key);
    byMonth.set(key, 0);
  }
  for (const p of payments) {
    const key = p.paymentDate ? p.paymentDate.toLocaleString('en-US', { month: 'short' }) : null;
    if (key && byMonth.has(key)) byMonth.set(key, byMonth.get(key)! + Number(p.amount));
  }
  const commission_by_month = monthOrder.map((month) => ({
    month,
    commission: Math.round((byMonth.get(month) ?? 0) * COMMISSION_RATE * 100) / 100,
  }));

  const totalAgg = await prisma.payment.aggregate({
    where: { paymentStatus: 'completed' },
    _sum: { amount: true },
  });
  const total_earned = Math.round(Number(totalAgg._sum.amount ?? 0) * COMMISSION_RATE * 100) / 100;

  return res.json({
    area_availability,
    total_english,
    commission_by_month,
    commission_rate: COMMISSION_RATE,
    total_earned,
  });
}
