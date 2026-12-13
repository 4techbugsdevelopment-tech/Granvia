import { prisma } from '../prisma';
import { parseJsonField } from './serialize';

// Several employer-facing lists include guard profile data keyed `guard_profile`
// in JSON. Prisma can't model that as an optional relation off a required FK
// without risking "required relation missing" errors, so we enrich manually:
// one batched lookup by guard_user_id.

function guardProfileSubset(p: {
  id: string;
  userId: string;
  employeeId: string;
  fullName: string | null;
  mobile: string | null;
  gender: string | null;
  dob: Date | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  skills: string | null;
  languages: string | null;
  experience: string | null;
  qualification: string | null;
  policeVerificationStatus: string;
  verificationStatus: string;
  aadhaarStatus: string;
  avatarUrl: string | null;
  user?: { profileType: string | null } | null;
}) {
  return {
    id: p.id,
    employee_id: p.employeeId,
    user_id: p.userId,
    full_name: p.fullName,
    designation: p.user?.profileType ?? null,
    mobile: p.mobile,
    gender: p.gender,
    dob: p.dob,
    address: p.address,
    city: p.city,
    state: p.state,
    pincode: p.pincode,
    skills: parseJsonField(p.skills),
    languages: parseJsonField(p.languages),
    experience: p.experience,
    qualification: p.qualification,
    police_verification_status: p.policeVerificationStatus,
    verification_status: p.verificationStatus,
    aadhaar_status: p.aadhaarStatus,
    avatar_url: p.avatarUrl,
  };
}

/** Attaches `guard_profile` to each snake_cased row using its `guard_user_id`. */
export async function attachGuardProfiles<T extends { guard_user_id?: string | null }>(
  rows: T[]
): Promise<(T & { guard_profile: ReturnType<typeof guardProfileSubset> | null })[]> {
  const ids = [...new Set(rows.map((r) => r.guard_user_id).filter(Boolean))] as string[];

  const profiles = ids.length
    ? await prisma.guardProfile.findMany({
        where: { userId: { in: ids } },
        select: {
          id: true,
          userId: true,
          employeeId: true,
          fullName: true,
          mobile: true,
          gender: true,
          dob: true,
          address: true,
          city: true,
          state: true,
          pincode: true,
          skills: true,
          languages: true,
          experience: true,
          qualification: true,
          policeVerificationStatus: true,
          verificationStatus: true,
          aadhaarStatus: true,
          avatarUrl: true,
          user: { select: { profileType: true } },
        },
      })
    : [];

  const map = new Map(profiles.map((p) => [p.userId, guardProfileSubset(p)]));

  return rows.map((r) => ({
    ...r,
    guard_profile: r.guard_user_id ? map.get(r.guard_user_id) ?? null : null,
  }));
}

type AttendanceAllocationRow = {
  site_id?: string | null;
  job_id?: string | null;
  job?: {
    id?: string;
    title?: string | null;
    category?: string | null;
    guard_type?: string | null;
    shift_type?: string | null;
    duty_hours?: string | null;
    start_date?: string | Date | null;
    site?: { id?: string; site_name?: string | null } | null;
    company?: { id?: string; company_name?: string | null } | null;
  } | null;
};

/**
 * Adds the allocation represented by the attendance row itself. The direct
 * attendance site_id wins over the job's current site so historical rows do
 * not silently move when a job is later reassigned.
 */
export async function attachAttendanceAllocations<T extends Record<string, unknown>>(rows: T[]) {
  const allocationRows = rows as Array<T & AttendanceAllocationRow>;
  const siteIds = [...new Set(allocationRows.map(row => row.site_id).filter(Boolean))] as string[];
  const sites = siteIds.length
    ? await prisma.companySite.findMany({
        where: { id: { in: siteIds } },
        select: { id: true, siteName: true, companyId: true },
      })
    : [];
  const siteById = new Map(sites.map(site => [site.id, site]));

  return allocationRows.map(row => {
    const exactSite = row.site_id ? siteById.get(row.site_id) : null;
    const job = row.job;
    return {
      ...row,
      allocation: {
        job_id: row.job_id ?? job?.id ?? null,
        job_title: job?.title ?? null,
        designation: job?.guard_type ?? job?.category ?? job?.title ?? null,
        company_name: job?.company?.company_name ?? null,
        site_id: row.site_id ?? job?.site?.id ?? null,
        site_name: exactSite?.siteName ?? job?.site?.site_name ?? null,
        employment_start_date: job?.start_date ?? null,
        shift_type: job?.shift_type ?? null,
        duty_hours: job?.duty_hours ?? null,
      },
    };
  });
}
