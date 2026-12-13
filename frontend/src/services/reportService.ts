import { apiClient } from '../lib/apiClient';

export async function getEmployerReportCounts(companyId?: string) {
  const { data } = await apiClient.get('/employer/reports/counts', { params: { company_id: companyId } });
  return data;
}

export type AdminReportCounts = {
  guards: number;
  employers: number;
  jobs: number;
  active_jobs: number;
  pending_jobs: number;
  applications: number;
  attendance_today: number;
  payments: number;
};

export async function getAdminReportCounts(): Promise<AdminReportCounts> {
  const { data } = await apiClient.get('/admin/reports/counts');
  return data;
}

// ── Admin platform-wide views ─────────────────────────────────────────────────

export type AdminAttendanceRecord = {
  id: string;
  guard_profile: { full_name: string | null } | null;
  allocation?: { job_title: string | null; company_name: string | null; site_name: string | null; designation: string | null; employment_start_date: string | null; shift_type: string | null; duty_hours: string | null };
  job: { title: string | null; site: { site_name: string | null; latitude: number | string | null; longitude: number | string | null } | null; company: { company_name: string | null } | null } | null;
  attendance_date: string;
  in_time: string | null;
  out_time: string | null;
  check_in_latitude: number | string | null;
  check_in_longitude: number | string | null;
  check_in_location_name: string | null;
  check_out_latitude: number | string | null;
  check_out_longitude: number | string | null;
  check_out_location_name: string | null;
  entry_mode: string;
  checkout_method: string | null;
  total_hours: number | null;
  status: string;
  settlement: { id: string; amount: number | string; payment_status: string; payment_date: string | null } | null;
  audit_events: AdminAttendanceAuditEvent[];
};

export type AdminAttendanceAuditEvent = {
  id: string;
  event_type: string;
  event_at: string;
  actor_user_id: string | null;
  actor_role: string | null;
  actor: { id: string; email: string; role: string } | null;
  device_latitude: number | string | null;
  device_longitude: number | string | null;
  device_location_name: string | null;
  ip_address: string | null;
  user_agent: string | null;
  remarks: string | null;
};

export type AdminAttendanceRequest = {
  id: string;
  request_type: string;
  status: string;
  message: string;
  employer_remarks: string | null;
  created_at: string;
  decided_at: string | null;
  guard_profile: { full_name: string | null } | null;
  job: { title: string | null; site: { site_name: string | null } | null } | null;
  audit_events: AdminAttendanceAuditEvent[];
};

export type AdminAttendance = {
  stats: { checked_in_today: number; active: number; verified: number; pending: number };
  records: AdminAttendanceRecord[];
  attendance_requests: AdminAttendanceRequest[];
};

export type AdminAttendanceFilters = Partial<{
  employer_id: string;
  company_id: string;
  site_id: string;
  guard_id: string;
  job_id: string;
  status: string;
  date_from: string;
  date_to: string;
}>;

export async function getAdminAttendance(params?: AdminAttendanceFilters): Promise<AdminAttendance> {
  const { data } = await apiClient.get('/admin/attendance', { params });
  return data;
}

export async function updateAdminAttendanceStatus(recordId: string, status: 'approved' | 'rejected', remarks?: string) {
  const { data } = await apiClient.patch(`/admin/attendance/${recordId}/status`, {
    status,
    employer_remarks: remarks,
  });
  return data;
}

export type AdminHiringFilters = Partial<{
  employer_id: string;
  company_id: string;
  site_id: string;
  status: string;
  date_from: string;
  date_to: string;
  page: string;
  page_size: string;
}>;

export type AdminHiringOption = { id: string; label: string; status: string };
export type AdminHiringOptions = {
  employers: AdminHiringOption[];
  companies: (AdminHiringOption & { employer_id: string })[];
  sites: (AdminHiringOption & { company_id: string })[];
};

export type AdminHiring = {
  summary: {
    total_hirings: number;
    associates: number;
    employers: number;
    companies: number;
    sites: number;
    recorded_hire_dates: number;
    inferred_hire_dates: number;
  };
  status_counts: Record<string, number>;
  warnings: { code: string; message: string }[];
  breakdown: {
    employer_id: string | null;
    employer: string;
    company_id: string | null;
    company: string;
    site_id: string | null;
    site: string;
    hiring_count: number;
    associates: number;
  }[];
  hires: {
    application_id: string;
    associate_id: string;
    associate: string;
    employer_id: string | null;
    employer: string;
    employer_email: string | null;
    company_id: string | null;
    company: string;
    site_id: string | null;
    site: string;
    job_id: string;
    job: string;
    applied_at: string;
    hired_at: string;
    hire_date_source: 'recorded' | 'inferred';
    status: string;
  }[];
  pagination: { page: number; page_size: number; total: number; total_pages: number };
  timezone: 'Asia/Kolkata';
};

export async function getAdminHiring(params?: AdminHiringFilters, signal?: AbortSignal): Promise<AdminHiring> {
  const { data } = await apiClient.get('/admin/hiring', { params, signal });
  return data;
}

export async function getAdminHiringOptions(signal?: AbortSignal): Promise<AdminHiringOptions> {
  const { data } = await apiClient.get('/admin/hiring/options', { signal });
  return data;
}

export type AdminAnalytics = {
  area_availability: { area: string; available: number; deployed: number; total: number; languages: { English: number } }[];
  total_english: number;
  commission_by_month: { month: string; commission: number }[];
  commission_rate: number;
  total_earned: number;
};

export async function getAdminAnalytics(): Promise<AdminAnalytics> {
  const { data } = await apiClient.get('/admin/reports/analytics');
  return data;
}
