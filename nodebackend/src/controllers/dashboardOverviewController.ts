import { Request, Response } from 'express';
import { prisma } from '../prisma';
import { HIRED_APPLICATION_STATUSES } from '../services/jobOfferWorkflow';
import { hasValidCoordinates, validCoordinate } from '../utils/coordinates';

type SiteScope = { employerUserId?: string };

type DashboardAreaAssociate = { city: string | null };
type DashboardAreaJob = { site: { city: string | null } | null };

export const validDashboardCoordinate = validCoordinate;

export function dashboardScopeForEmployer(employerUserId: string): SiteScope {
  return { employerUserId };
}

export function buildDashboardAreaStats(associates: DashboardAreaAssociate[], jobs: DashboardAreaJob[]) {
  const cities = new Map<string, { associates: number; jobs: number }>();
  for (const associate of associates) {
    const city = associate.city?.trim() || 'Unknown';
    const current = cities.get(city) ?? { associates: 0, jobs: 0 };
    current.associates += 1;
    cities.set(city, current);
  }
  for (const job of jobs) {
    const city = job.site?.city?.trim() || 'Unknown';
    const current = cities.get(city) ?? { associates: 0, jobs: 0 };
    current.jobs += 1;
    cities.set(city, current);
  }
  return [...cities.entries()]
    .map(([city, totals]) => ({ city, ...totals }))
    .sort((left, right) => (right.associates + right.jobs) - (left.associates + left.jobs) || left.city.localeCompare(right.city))
    .slice(0, 5);
}

function indiaTodayDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? '';
  return new Date(`${value('year')}-${value('month')}-${value('day')}T00:00:00.000Z`);
}

async function dashboardSummary(scope: SiteScope) {
  const employerScoped = Boolean(scope.employerUserId);
  const [jobs, applications, applicationCount, attendanceToday, organizationCount] = await Promise.all([
    prisma.jobPost.findMany({
      where: scope,
      select: { id: true, status: true, guardsRequired: true, site: { select: { city: true } } },
    }),
    employerScoped
      ? prisma.jobApplication.findMany({
          where: scope,
          select: { guardUserId: true, status: true },
        })
      : Promise.resolve([]),
    prisma.jobApplication.count({ where: scope }),
    prisma.attendanceRecord.count({ where: { ...scope, attendanceDate: indiaTodayDate() } }),
    employerScoped
      ? prisma.employerCompany.count({ where: scope })
      : prisma.user.count({ where: { role: 'employer' } }),
  ]);

  const workforceIds = employerScoped
    ? [...new Set(applications
        .filter(application => (HIRED_APPLICATION_STATUSES as readonly string[]).includes(application.status))
        .map(application => application.guardUserId))]
    : null;
  const associates = await prisma.user.findMany({
    where: employerScoped
      ? { role: 'guard', id: { in: workforceIds ?? [] } }
      : { role: 'guard' },
    select: {
      id: true,
      accountStatus: true,
      guardProfile: {
        select: {
          city: true,
          aadhaarStatus: true,
          policeVerificationStatus: true,
        },
      },
    },
  });
  const verifiedAssociates = associates.filter(associate =>
    associate.guardProfile?.aadhaarStatus.toLowerCase() === 'verified'
    && associate.guardProfile?.policeVerificationStatus.toLowerCase() === 'verified');
  const activeJobs = jobs.filter(job => job.status.toLowerCase() === 'active');

  return {
    metrics: {
      total_associates: associates.length,
      active_associates: associates.filter(associate => associate.accountStatus.toLowerCase() === 'active').length,
      organizations: organizationCount,
      jobs_posted: jobs.length,
      open_positions: activeJobs.reduce((total, job) => total + Math.max(0, job.guardsRequired ?? 0), 0),
      attendance_today: attendanceToday,
      applications: applicationCount,
      pending_approvals: jobs.filter(job => job.status.toLowerCase() === 'pending_approval').length,
    },
    area_stats: buildDashboardAreaStats(
      associates.map(associate => ({ city: associate.guardProfile?.city ?? null })),
      jobs,
    ),
    associate_status: {
      active: associates.filter(associate => associate.accountStatus.toLowerCase() === 'active').length,
      blocked: associates.filter(associate => associate.accountStatus.toLowerCase() === 'blocked').length,
      fully_verified: verifiedAssociates.length,
      pending_verification: associates.length - verifiedAssociates.length,
    },
  };
}

async function siteOverview(scope: SiteScope) {
  const sites = await prisma.companySite.findMany({
    where: scope,
    select: {
      id: true,
      companyId: true,
      employerUserId: true,
      siteName: true,
      address: true,
      city: true,
      state: true,
      latitude: true,
      longitude: true,
      status: true,
      locationVerificationStatus: true,
    },
    orderBy: [{ siteName: 'asc' }, { id: 'asc' }],
  });

  const companyIds = [...new Set(sites.map(site => site.companyId))];
  const employerIds = [...new Set(sites.map(site => site.employerUserId).filter(Boolean) as string[])];
  const [companies, employers, assignments] = await Promise.all([
    companyIds.length
      ? prisma.employerCompany.findMany({
          where: { id: { in: companyIds } },
          select: { id: true, companyName: true, accountStatus: true },
        })
      : [],
    employerIds.length
      ? prisma.user.findMany({
          where: { id: { in: employerIds } },
          select: { id: true, fullName: true },
        })
      : [],
    sites.length
      ? prisma.jobApplication.findMany({
          where: {
            status: { in: [...HIRED_APPLICATION_STATUSES] },
            ...(scope.employerUserId ? { employerUserId: scope.employerUserId } : {}),
          },
          select: { guardUserId: true, siteId: true, job: { select: { siteId: true } } },
        })
      : [],
  ]);

  const companyById = new Map(companies.map(company => [company.id, company]));
  const employerById = new Map(employers.map(employer => [employer.id, employer]));
  const associatesBySite = new Map<string, Set<string>>();
  for (const assignment of assignments) {
    const siteId = assignment.siteId ?? assignment.job.siteId;
    if (!siteId) continue;
    const associateIds = associatesBySite.get(siteId) ?? new Set<string>();
    associateIds.add(assignment.guardUserId);
    associatesBySite.set(siteId, associateIds);
  }

  return sites.map(site => {
    const company = companyById.get(site.companyId);
    return {
      id: site.id,
      company_id: site.companyId,
      employer_id: site.employerUserId,
      site_name: site.siteName,
      address: site.address,
      city: site.city,
      state: site.state,
      latitude: site.latitude,
      longitude: site.longitude,
      status: site.status,
      location_verification_status: site.locationVerificationStatus,
      company_name: company?.companyName ?? 'Company',
      company_status: company?.accountStatus ?? null,
      employer_name: site.employerUserId ? employerById.get(site.employerUserId)?.fullName ?? 'Employer' : 'Employer',
      allocated_associate_count: associatesBySite.get(site.id)?.size ?? 0,
      has_valid_coordinates: hasValidCoordinates(site.latitude, site.longitude),
    };
  });
}

async function dashboardActivities(scope: SiteScope) {
  const [jobs, applications, interviews, attendance, sites, companies] = await Promise.all([
    prisma.jobPost.findMany({
      where: scope,
      orderBy: { updatedAt: 'desc' },
      take: 12,
      select: { id: true, title: true, status: true, createdAt: true, updatedAt: true },
    }),
    prisma.jobApplication.findMany({
      where: scope,
      orderBy: { updatedAt: 'desc' },
      take: 12,
      select: { id: true, guardUserId: true, status: true, createdAt: true, updatedAt: true, job: { select: { title: true } } },
    }),
    prisma.interviewRequest.findMany({
      where: scope,
      orderBy: { updatedAt: 'desc' },
      take: 10,
      select: { id: true, guardUserId: true, status: true, requestType: true, createdAt: true, updatedAt: true, job: { select: { title: true } } },
    }),
    prisma.attendanceRecord.findMany({
      where: scope,
      orderBy: { updatedAt: 'desc' },
      take: 10,
      select: { id: true, guardUserId: true, status: true, createdAt: true, updatedAt: true, job: { select: { title: true } } },
    }),
    prisma.companySite.findMany({
      where: scope,
      orderBy: { updatedAt: 'desc' },
      take: 8,
      select: { id: true, siteName: true, status: true, createdAt: true, updatedAt: true },
    }),
    prisma.employerCompany.findMany({
      where: scope,
      orderBy: { updatedAt: 'desc' },
      take: 8,
      select: { id: true, companyName: true, accountStatus: true, createdAt: true, updatedAt: true },
    }),
  ]);

  const guardIds = [...new Set([
    ...applications.map(row => row.guardUserId),
    ...interviews.map(row => row.guardUserId),
    ...attendance.map(row => row.guardUserId),
  ])];
  const guards = guardIds.length
    ? await prisma.guardProfile.findMany({ where: { userId: { in: guardIds } }, select: { userId: true, fullName: true } })
    : [];
  const guardById = new Map(guards.map(guard => [guard.userId, guard.fullName ?? 'Associate']));
  const changedAt = (createdAt: Date, updatedAt: Date) => updatedAt.getTime() > createdAt.getTime() ? updatedAt : createdAt;
  const action = (createdAt: Date, updatedAt: Date, created: string, updated: string) => updatedAt.getTime() > createdAt.getTime() + 1000 ? updated : created;

  const activities = [
    ...jobs.map(row => ({
      id: `job:${row.id}:${row.updatedAt.toISOString()}`,
      type: 'job',
      description: `${action(row.createdAt, row.updatedAt, 'Job created', 'Job updated')}: ${row.title}`,
      occurred_at: changedAt(row.createdAt, row.updatedAt),
      associated_user: null,
      status: row.status,
      destination: { page: 'jobs', record_id: row.id },
    })),
    ...applications.map(row => ({
      id: `application:${row.id}:${row.updatedAt.toISOString()}`,
      type: row.status === 'hired' || row.status === 'joined' ? 'hire' : 'application',
      description: `${row.status === 'hired' || row.status === 'joined' ? 'Associate hired' : 'Application updated'} for ${row.job.title}`,
      occurred_at: changedAt(row.createdAt, row.updatedAt),
      associated_user: guardById.get(row.guardUserId) ?? 'Associate',
      status: row.status,
      destination: { page: 'applicants', record_id: row.id },
    })),
    ...interviews.map(row => ({
      id: `interview:${row.id}:${row.updatedAt.toISOString()}`,
      type: 'interview',
      description: `${row.requestType} interview ${row.status} for ${row.job?.title ?? 'job'}`,
      occurred_at: changedAt(row.createdAt, row.updatedAt),
      associated_user: guardById.get(row.guardUserId) ?? 'Associate',
      status: row.status,
      destination: { page: 'interviews', record_id: row.id },
    })),
    ...attendance.map(row => ({
      id: `attendance:${row.id}:${row.updatedAt.toISOString()}`,
      type: 'attendance',
      description: `Attendance ${row.status.replaceAll('_', ' ')} for ${row.job?.title ?? 'job'}`,
      occurred_at: changedAt(row.createdAt, row.updatedAt),
      associated_user: guardById.get(row.guardUserId) ?? 'Associate',
      status: row.status,
      destination: { page: 'attendance', record_id: row.id },
    })),
    ...sites.map(row => ({
      id: `site:${row.id}:${row.updatedAt.toISOString()}`,
      type: 'site',
      description: `${action(row.createdAt, row.updatedAt, 'Site registered', 'Site updated')}: ${row.siteName}`,
      occurred_at: changedAt(row.createdAt, row.updatedAt),
      associated_user: null,
      status: row.status,
      destination: { page: 'sites', record_id: row.id },
    })),
    ...companies.map(row => ({
      id: `company:${row.id}:${row.updatedAt.toISOString()}`,
      type: 'company',
      description: `${action(row.createdAt, row.updatedAt, 'Company registered', 'Company updated')}: ${row.companyName}`,
      occurred_at: changedAt(row.createdAt, row.updatedAt),
      associated_user: null,
      status: row.accountStatus,
      destination: { page: 'companies', record_id: row.id },
    })),
  ];

  return activities
    .sort((left, right) => right.occurred_at.getTime() - left.occurred_at.getTime())
    .slice(0, 20)
    .map(row => ({ ...row, occurred_at: row.occurred_at.toISOString() }));
}

/** GET /employer/dashboard/overview */
export async function employerOverview(req: Request, res: Response) {
  const scope = dashboardScopeForEmployer(req.user!.id);
  const [sites, activities, summary] = await Promise.all([
    siteOverview(scope),
    dashboardActivities(scope),
    dashboardSummary(scope),
  ]);
  return res.json({ sites, activities, ...summary });
}

/** GET /admin/dashboard/overview */
export async function adminOverview(_req: Request, res: Response) {
  const scope = {};
  const [sites, activities, summary] = await Promise.all([
    siteOverview(scope),
    dashboardActivities(scope),
    dashboardSummary(scope),
  ]);
  return res.json({ sites, activities, ...summary });
}
