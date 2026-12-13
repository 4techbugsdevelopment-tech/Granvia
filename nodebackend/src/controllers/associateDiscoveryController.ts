import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../prisma';
import { HttpError } from '../utils/http';
import { parseJsonField, snakeKeys } from '../utils/serialize';
import { HIRED_APPLICATION_STATUSES } from '../services/jobOfferWorkflow';
import { ACTIVE_INTERVIEW_STATUSES } from '../services/interviewWorkflow';
import { hasValidCoordinates } from '../utils/coordinates';
import { requestBaseUrl } from '../utils/requestBaseUrl';
import { urlFor } from '../utils/fileStorage';

const querySchema = z.object({
  company_id: z.string().uuid(),
  site_id: z.string().uuid().optional(),
  job_id: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  radius_km: z.coerce.number().positive().max(100).default(25),
  designation: z.string().trim().max(120).optional(),
  category: z.string().trim().max(120).optional(),
  skill: z.string().trim().max(120).optional(),
  location: z.string().trim().max(120).optional(),
  availability: z.enum(['available', 'Daily', 'Weekly', 'Regular']).optional(),
  verification_status: z.enum(['pending', 'verified', 'rejected']).optional(),
}).strict();

const ACTIVE_INTERVIEW_SET = new Set<string>(ACTIVE_INTERVIEW_STATUSES);

const roundCoordinate = (value: Prisma.Decimal | null) => value == null ? null : Number(Number(value).toFixed(3));
const toRadians = (value: number) => value * Math.PI / 180;
function distanceKm(from: { lat: number; lng: number }, to: { lat: number; lng: number }) {
  const earthKm = 6371;
  const lat = toRadians(to.lat - from.lat);
  const lng = toRadians(to.lng - from.lng);
  const a = Math.sin(lat / 2) ** 2 + Math.cos(toRadians(from.lat)) * Math.cos(toRadians(to.lat)) * Math.sin(lng / 2) ** 2;
  return earthKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function ownedCompany(employerUserId: string, companyId: string) {
  const company = await prisma.employerCompany.findFirst({ where: { id: companyId, employerUserId, accountStatus: 'active' }, select: { id: true, companyName: true } });
  if (!company) throw new HttpError(404, 'Active company not found in your employer account.');
  return company;
}

async function searchOrigin(employerUserId: string, companyId: string, siteId?: string) {
  if (!siteId) return null;
  const site = await prisma.companySite.findFirst({ where: { id: siteId, companyId, employerUserId }, select: { id: true, siteName: true, latitude: true, longitude: true, city: true, state: true } });
  if (!site) throw new HttpError(422, 'Select a site belonging to this company.');
  if (!hasValidCoordinates(site.latitude, site.longitude)) throw new HttpError(422, 'The selected site needs verified map coordinates before radius search can be used.');
  return { ...site, lat: Number(site.latitude), lng: Number(site.longitude) };
}

async function assertJobScope(employerUserId: string, companyId: string, jobId?: string) {
  if (!jobId) return null;
  const job = await prisma.jobPost.findFirst({ where: { id: jobId, companyId, employerUserId }, select: { id: true, title: true, guardType: true, category: true, requiredSkills: true } });
  if (!job) throw new HttpError(422, 'Select a job belonging to this company.');
  return job;
}

function selectScopedInterviewRequest<T extends { jobId: string | null; status: string }>(requests: T[], jobId: string | null): T | null {
  const matching = requests.filter(row => (row.jobId ?? null) === jobId);
  if (!matching.length) return null;
  return matching.find(row => ACTIVE_INTERVIEW_SET.has(row.status.toLowerCase())) ?? matching[0];
}

export async function index(req: Request, res: Response) {
  const input = querySchema.parse(req.query);
  const employerUserId = req.user!.id;
  const [company, origin, job, companySites, companyJobs, associateTypes] = await Promise.all([
    ownedCompany(employerUserId, input.company_id),
    searchOrigin(employerUserId, input.company_id, input.site_id),
    assertJobScope(employerUserId, input.company_id, input.job_id),
    prisma.companySite.findMany({
      where: { companyId: input.company_id, employerUserId },
      select: { id: true, siteName: true, city: true, state: true, latitude: true, longitude: true, status: true },
      orderBy: { siteName: 'asc' },
    }),
    prisma.jobPost.findMany({
      where: { companyId: input.company_id, employerUserId },
      select: { id: true, title: true, guardType: true, category: true, status: true },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.associateType.findMany({
      where: { status: 'active' },
      select: { code: true, name: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  const availabilityWhere = input.availability && input.availability !== 'available'
    ? { active: true, frequency: input.availability }
    : { active: true };
  const [available, busy] = await Promise.all([
    prisma.guardAvailability.findMany({ where: availabilityWhere, distinct: ['guardUserId'], select: { guardUserId: true } }),
    prisma.jobApplication.findMany({ where: { status: { in: [...HIRED_APPLICATION_STATUSES] } }, distinct: ['guardUserId'], select: { guardUserId: true } }),
  ]);
  const availableIds = available.map(row => row.guardUserId);
  const busyIds = busy.map(row => row.guardUserId);
  const typeLabelMap = new Map(associateTypes.map(row => [row.code, row.name]));
  const baseFilterOptions = {
    sites: companySites.map(site => ({
      id: site.id,
      site_name: site.siteName,
      city: site.city,
      state: site.state,
      has_valid_coordinates: hasValidCoordinates(site.latitude, site.longitude),
    })),
    jobs: companyJobs.map(item => ({ id: item.id, title: item.title, guard_type: item.guardType, category: item.category, status: item.status })),
    designations: associateTypes,
    skills: [] as string[],
    availability_frequencies: ['Daily', 'Weekly', 'Regular'],
  };

  if (!availableIds.length) {
    return res.json({
      company: snakeKeys(company),
      search_origin: origin ? { site_id: origin.id, site_name: origin.siteName, latitude: origin.lat, longitude: origin.lng } : null,
      radius_km: input.radius_km,
      coordinate_summary: { total_matching: 0, mapped_count: 0, unmapped_count: 0, excluded_missing_coordinates_count: 0 },
      filter_options: baseFilterOptions,
      associates: [],
    });
  }

  const designation = input.designation || input.category || job?.guardType || undefined;
  const skill = input.skill || ((parseJsonField(job?.requiredSkills) as string[] | null)?.[0] ?? undefined);
  const profiles = await prisma.guardProfile.findMany({
    where: {
      userId: { in: availableIds, ...(busyIds.length ? { notIn: busyIds } : {}) },
      user: {
        role: 'guard',
        accountStatus: 'active',
        ...(designation ? { profileType: designation } : {}),
      },
      ...(input.verification_status ? { verificationStatus: input.verification_status } : {}),
      ...(skill ? { skills: { contains: skill } } : {}),
      ...(input.location ? { OR: [{ city: { contains: input.location } }, { state: { contains: input.location } }] } : {}),
      ...(input.search ? {
        OR: [
          { fullName: { contains: input.search } },
          { city: { contains: input.search } },
          { state: { contains: input.search } },
          { skills: { contains: input.search } },
          { employeeId: { contains: input.search } },
          { user: { fullName: { contains: input.search } } },
          { user: { profileType: { contains: input.search } } },
        ],
      } : {}),
    },
    include: { user: { select: { fullName: true, profileType: true, accountStatus: true } } },
    orderBy: [{ verificationStatus: 'desc' }, { updatedAt: 'desc' }],
    take: 500,
  });

  const evaluated = profiles.map(profile => {
    const valid = hasValidCoordinates(profile.latitude, profile.longitude);
    const precise = valid ? { lat: Number(profile.latitude), lng: Number(profile.longitude) } : null;
    const distance = origin && precise ? distanceKm({ lat: origin.lat, lng: origin.lng }, precise) : null;
    return { profile, valid, distance };
  });

  const excludedMissingCoords = origin ? evaluated.filter(row => !row.valid).length : 0;
  const withinRadius = evaluated.filter(row => !origin || (row.distance != null && row.distance <= input.radius_km));
  const mappedCount = withinRadius.filter(row => row.valid).length;
  const unmappedCount = withinRadius.length - mappedCount;

  const guardIds = withinRadius.map(row => row.profile.userId);
  const [requests, applications, availabilities] = await Promise.all([
    guardIds.length
      ? prisma.interviewRequest.findMany({
          where: { employerUserId, companyId: input.company_id, guardUserId: { in: guardIds } },
          include: { job: { select: { id: true, title: true } } },
          orderBy: { createdAt: 'desc' },
        })
      : [],
    guardIds.length
      ? prisma.jobApplication.findMany({
          where: { companyId: input.company_id, guardUserId: { in: guardIds } },
          select: { id: true, guardUserId: true, jobId: true, status: true },
        })
      : [],
    guardIds.length
      ? prisma.guardAvailability.findMany({
          where: { guardUserId: { in: guardIds }, active: true },
          select: { guardUserId: true, durationHours: true, frequency: true, days: true, startTime: true },
        })
      : [],
  ]);

  const requestsByGuard = new Map<string, typeof requests>();
  for (const request of requests) {
    const bucket = requestsByGuard.get(request.guardUserId) ?? [];
    bucket.push(request);
    requestsByGuard.set(request.guardUserId, bucket);
  }
  const applicationByGuard = new Map<string, typeof applications[number]>();
  for (const application of applications) {
    if (input.job_id && application.jobId === input.job_id) {
      applicationByGuard.set(application.guardUserId, application);
    } else if (!applicationByGuard.has(application.guardUserId)) {
      applicationByGuard.set(application.guardUserId, application);
    }
  }
  const availabilityByGuard = new Map<string, Array<{ duration_hours: number; frequency: string; days: string[]; start_time: string }>>();
  for (const slot of availabilities) {
    const bucket = availabilityByGuard.get(slot.guardUserId) ?? [];
    bucket.push({
      duration_hours: slot.durationHours,
      frequency: slot.frequency,
      days: (parseJsonField(slot.days) as string[] | null) ?? [],
      start_time: slot.startTime,
    });
    availabilityByGuard.set(slot.guardUserId, bucket);
  }

  const allSkills = [...new Set(profiles.flatMap(profile => {
    const parsed = parseJsonField(profile.skills);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : [];
  }))].sort();

  const targetJobId = input.job_id ?? null;

  return res.json({
    company: snakeKeys(company),
    search_origin: origin ? { site_id: origin.id, site_name: origin.siteName, latitude: origin.lat, longitude: origin.lng, city: origin.city, state: origin.state } : null,
    radius_km: input.radius_km,
    coordinate_summary: {
      total_matching: withinRadius.length,
      mapped_count: mappedCount,
      unmapped_count: unmappedCount,
      excluded_missing_coordinates_count: excludedMissingCoords,
    },
    filter_options: {
      ...baseFilterOptions,
      skills: allSkills,
    },
    associates: withinRadius.sort((a, b) => (a.distance ?? Number.MAX_VALUE) - (b.distance ?? Number.MAX_VALUE)).map(({ profile, valid, distance }) => {
      const guardRequests = requestsByGuard.get(profile.userId) ?? [];
      const scopedRequest = selectScopedInterviewRequest(guardRequests, targetJobId);
      const relatedApplication = applicationByGuard.get(profile.userId);
      return {
        user_id: profile.userId,
        employee_id: profile.employeeId,
        full_name: profile.fullName || profile.user.fullName,
        designation: profile.user.profileType,
        designation_label: profile.user.profileType ? (typeLabelMap.get(profile.user.profileType) ?? profile.user.profileType) : null,
        category: profile.user.profileType,
        city: profile.city,
        state: profile.state,
        skills: parseJsonField(profile.skills) ?? [],
        languages: parseJsonField(profile.languages) ?? [],
        experience: profile.experience,
        qualification: profile.qualification,
        verification_status: profile.verificationStatus,
        aadhaar_status: profile.aadhaarStatus,
        police_verification_status: profile.policeVerificationStatus,
        avatar_url: profile.avatarUrl,
        availability: availabilityByGuard.get(profile.userId) ?? [],
        has_valid_coordinates: valid,
        map_latitude: valid ? roundCoordinate(profile.latitude) : null,
        map_longitude: valid ? roundCoordinate(profile.longitude) : null,
        distance_km: distance == null ? null : Number(distance.toFixed(1)),
        interview_request: scopedRequest ? snakeKeys(scopedRequest) : null,
        interview_requests: snakeKeys(guardRequests),
        application: relatedApplication ? snakeKeys(relatedApplication) : null,
      };
    }),
  });
}

async function hasDiscoveryAccess(employerUserId: string, companyId: string, guardUserId: string) {
  const [availability, activeEmployment, relationship] = await Promise.all([
    prisma.guardAvailability.findFirst({ where: { guardUserId, active: true }, select: { id: true } }),
    prisma.jobApplication.findFirst({ where: { guardUserId, status: { in: [...HIRED_APPLICATION_STATUSES] } }, select: { id: true } }),
    prisma.jobApplication.findFirst({ where: { guardUserId, companyId, employerUserId }, select: { id: true } }),
  ]);
  return !!relationship || (!!availability && !activeEmployment);
}

export async function show(req: Request, res: Response) {
  const companyId = z.string().uuid().parse(req.query.company_id);
  await ownedCompany(req.user!.id, companyId);
  if (!await hasDiscoveryAccess(req.user!.id, companyId, req.params.guard)) throw new HttpError(403, 'This Associate is not available to your company.');
  const guard = await prisma.user.findFirst({ where: { id: req.params.guard, role: 'guard', accountStatus: 'active' }, include: { guardProfile: true } });
  if (!guard?.guardProfile) throw new HttpError(404, 'Associate profile not found.');

  const [history, documents, requests, availabilities, associateType] = await Promise.all([
    prisma.jobApplication.findMany({
      where: { guardUserId: guard.id },
      include: {
        job: {
          select: {
            title: true,
            guardType: true,
            startDate: true,
            endDate: true,
            company: { select: { companyName: true } },
            site: { select: { siteName: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    prisma.guardDocument.findMany({
      where: { guardUserId: guard.id },
      select: { id: true, documentType: true, status: true, filePath: true, fileName: true, reviewedAt: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.interviewRequest.findMany({
      where: { employerUserId: req.user!.id, companyId, guardUserId: guard.id },
      include: {
        job: { select: { id: true, title: true } },
        auditEvents: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.guardAvailability.findMany({
      where: { guardUserId: guard.id, active: true },
      select: { id: true, durationHours: true, frequency: true, days: true, startTime: true },
      orderBy: { createdAt: 'desc' },
    }),
    guard.profileType
      ? prisma.associateType.findFirst({ where: { code: guard.profileType }, select: { name: true } })
      : Promise.resolve(null),
  ]);

  const hasCompanyApplication = history.some(row => row.employerUserId === req.user!.id && row.companyId === companyId);
  const hasActiveInterview = requests.some(row => ACTIVE_INTERVIEW_SET.has(row.status.toLowerCase()));
  const baseUrl = requestBaseUrl(req);
  const profile = guard.guardProfile;

  return res.json({
    associate: {
      user_id: guard.id,
      employee_id: profile.employeeId,
      full_name: profile.fullName || guard.fullName,
      designation: guard.profileType,
      designation_label: associateType?.name ?? guard.profileType,
      category: guard.profileType,
      city: profile.city,
      state: profile.state,
      avatar_url: profile.avatarUrl || guard.avatarUrl,
      skills: parseJsonField(profile.skills) ?? [],
      languages: parseJsonField(profile.languages) ?? [],
      experience: profile.experience,
      qualification: profile.qualification,
      verification_status: profile.verificationStatus,
      aadhaar_status: profile.aadhaarStatus,
      police_verification_status: profile.policeVerificationStatus,
      availability: availabilities.map(slot => ({
        id: slot.id,
        duration_hours: slot.durationHours,
        frequency: slot.frequency,
        days: (parseJsonField(slot.days) as string[] | null) ?? [],
        start_time: slot.startTime,
      })),
      has_company_application: hasCompanyApplication,
      can_reveal_contact: hasCompanyApplication || hasActiveInterview,
    },
    employment_history: history.map(row => {
      const ownCompany = row.employerUserId === req.user!.id && row.companyId === companyId;
      if (ownCompany) {
        return {
          id: row.id,
          is_own_company: true,
          employer_label: row.job.company?.companyName ?? 'Your company',
          status: row.status,
          applied_at: row.appliedAt,
          reviewed_at: row.reviewedAt,
          designation: row.job.guardType,
          start_date: row.job.startDate,
          end_date: row.job.endDate,
          job: snakeKeys(row.job),
        };
      }
      // Redact confidential employer, site, and internal application details for prior assignments.
      return {
        id: row.id,
        is_own_company: false,
        employer_label: 'Verified Prior Assignment',
        status: ['hired', 'joined', 'completed', 'released'].includes(row.status) ? row.status : 'prior_application',
        applied_at: row.appliedAt,
        reviewed_at: null,
        designation: row.job.guardType ?? 'Associate',
        start_date: row.job.startDate,
        end_date: row.job.endDate,
        job: {
          title: row.job.guardType ? `${row.job.guardType} Assignment` : 'Associate Assignment',
          guard_type: row.job.guardType,
          start_date: row.job.startDate,
          end_date: row.job.endDate,
          company: null,
          site: null,
        },
      };
    }),
    documents: documents.map(doc => ({
      id: doc.id,
      document_type: doc.documentType,
      status: doc.status,
      reviewed_at: doc.reviewedAt,
      created_at: doc.createdAt,
      download_url: hasCompanyApplication && doc.status === 'verified' ? urlFor('guard-documents', doc.filePath, baseUrl) : null,
      download_restricted_reason: hasCompanyApplication
        ? (doc.status === 'verified' ? null : 'Only verified documents can be downloaded.')
        : 'Document files become downloadable after an application is submitted.',
    })),
    interview_history: snakeKeys(requests),
  });
}

export async function contact(req: Request, res: Response) {
  const companyId = z.string().uuid().parse(req.query.company_id);
  await ownedCompany(req.user!.id, companyId);
  const [application, interview, guard] = await Promise.all([
    prisma.jobApplication.findFirst({ where: { guardUserId: req.params.guard, companyId, employerUserId: req.user!.id }, select: { id: true } }),
    prisma.interviewRequest.findFirst({ where: { guardUserId: req.params.guard, companyId, employerUserId: req.user!.id, status: { in: ['requested', 'pending', 'accepted', 'scheduled'] } }, select: { id: true } }),
    prisma.user.findFirst({ where: { id: req.params.guard, role: 'guard', accountStatus: 'active' }, include: { guardProfile: { select: { mobile: true } } } }),
  ]);
  if (!application && !interview) throw new HttpError(403, 'Create an interview request before accessing Associate contact details.');
  if (!guard) throw new HttpError(404, 'Associate account not found.');
  const mobile = guard.mobile || guard.guardProfile?.mobile;
  if (!mobile) throw new HttpError(404, 'No authorized phone number is available for this Associate.');
  const actorId = req.adminEmployerAccess?.actor_id ?? req.user!.id;
  console.info('[associate-contact-access]', JSON.stringify({ actor_id: actorId, employer_user_id: req.user!.id, company_id: companyId, guard_user_id: guard.id, interview_request_id: interview?.id ?? null, application_id: application?.id ?? null }));
  return res.json({ mobile, tel_url: `tel:${mobile.replace(/[^+\d]/g, '')}` });
}
