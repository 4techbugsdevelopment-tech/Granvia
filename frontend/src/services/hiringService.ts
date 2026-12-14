import { apiClient } from '../lib/apiClient';

export type InterviewRequestType = 'Phone Call' | 'Video Interview' | 'Offline Interview';
export type InterviewStatus = 'requested' | 'pending' | 'accepted' | 'rejected' | 'scheduled' | 'cancelled' | 'completed';
export type InterviewOutcome = 'selected' | 'not_selected' | 'on_hold' | 'completed';

export interface InterviewAuditEvent {
  id: string;
  interview_request_id: string;
  actor_user_id: string | null;
  action: string;
  old_status: string | null;
  new_status: string | null;
  snapshot: string | null;
  created_at: string;
}

export interface InterviewGuardProfile {
  id: string;
  employee_id: string;
  user_id: string;
  full_name: string | null;
  designation?: string | null;
  mobile: string | null;
  avatar_url: string | null;
  city?: string | null;
  state?: string | null;
  verification_status?: string;
}

export interface InterviewJobSummary {
  id: string;
  title: string;
  guard_type?: string | null;
  company?: { id: string; company_name: string } | null;
  site?: { id: string; site_name: string; city?: string | null } | null;
}

export interface InterviewRequestRecord {
  id: string;
  application_id: string | null;
  job_id: string | null;
  guard_user_id: string;
  employer_user_id: string | null;
  company_id: string | null;
  request_type: InterviewRequestType | string;
  preferred_date: string | null;
  preferred_time: string | null;
  scheduled_at: string | null;
  message: string | null;
  status: InterviewStatus | string;
  feedback: string | null;
  outcome: InterviewOutcome | string | null;
  cancelled_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  job: InterviewJobSummary | null;
  guard_profile: InterviewGuardProfile | null;
  audit_events?: InterviewAuditEvent[];
  // Compatibility aliases retained for legacy offer/agreement callers.
  job_posts?: InterviewJobSummary | null;
  guard_profiles?: InterviewGuardProfile | null;
}

function remap(record: any): any {
  const { job, guard_profile, ...rest } = record;
  return {
    ...rest,
    job: job ?? null,
    guard_profile: guard_profile ?? null,
    job_posts: job ?? null,
    guard_profiles: guard_profile ?? null,
  };
}

// ── Interview requests ────────────────────────────────────────────────────────

export async function listInterviewRequests(companyId?: string, managedCompanyId?: string): Promise<InterviewRequestRecord[]> {
  const url = managedCompanyId
    ? `/managed-companies/${managedCompanyId}/hr/interview-requests`
    : '/employer/interview-requests';
  const { data } = await apiClient.get(url, { params: managedCompanyId ? undefined : { company_id: companyId } });
  return (data ?? []).map(remap);
}

export async function createInterviewRequest(input: Record<string, unknown>, managedCompanyId?: string) {
  const url = managedCompanyId
    ? `/managed-companies/${managedCompanyId}/hr/interview-requests`
    : '/employer/interview-requests';
  const { data } = await apiClient.post(url, input);
  return data;
}

export async function updateInterviewRequest(id: string, updates: Record<string, unknown>, managedCompanyId?: string) {
  const url = managedCompanyId
    ? `/managed-companies/${managedCompanyId}/hr/interview-requests/${id}`
    : `/employer/interview-requests/${id}`;
  const { data } = await apiClient.patch(url, updates);
  return data;
}

export async function listMyInterviewRequests(): Promise<InterviewRequestRecord[]> {
  const { data } = await apiClient.get('/guard/interview-requests');
  return data ?? [];
}

export async function respondToInterviewRequest(id: string, status: 'accepted' | 'rejected', remarks?: string) {
  const { data } = await apiClient.patch(`/guard/interview-requests/${id}/respond`, { status, remarks });
  window.dispatchEvent(new Event('granvia:hiring-changed'));
  return data;
}

// ── Job offers ────────────────────────────────────────────────────────────────

export async function listJobOffers(companyId?: string) {
  const { data } = await apiClient.get('/employer/job-offers', { params: { company_id: companyId } });
  return (data ?? []).map(remap);
}

export async function createJobOffer(input: Record<string, unknown>) {
  const { data } = await apiClient.post('/employer/job-offers', input);
  return data;
}

export async function updateJobOffer(id: string, updates: Record<string, unknown>) {
  const { data } = await apiClient.patch(`/employer/job-offers/${id}`, updates);
  return data;
}

// ── Agreements ────────────────────────────────────────────────────────────────

export async function listAgreements(companyId?: string) {
  const { data } = await apiClient.get('/employer/agreements', { params: { company_id: companyId } });
  return (data ?? []).map(remap);
}

export async function createAgreement(input: Record<string, unknown>) {
  const { data } = await apiClient.post('/employer/agreements', input);
  return data;
}

export async function updateAgreement(id: string, updates: Record<string, unknown>) {
  const { data } = await apiClient.patch(`/employer/agreements/${id}`, updates);
  return data;
}

export async function regenerateAgreement(applicationId: string, reason: string) {
  const { data } = await apiClient.post('/employer/agreements/regenerate', { application_id: applicationId, reason });
  return data;
}

async function agreementPdf(url: string, filename: string, inline = false) {
  const { data } = await apiClient.get(url, { params: inline ? { disposition: 'inline' } : undefined, responseType: 'blob' });
  const objectUrl = URL.createObjectURL(data);
  if (inline) window.open(objectUrl, '_blank', 'noopener,noreferrer');
  else { const link = document.createElement('a'); link.href = objectUrl; link.download = filename; link.click(); }
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

export const downloadAgreement = (id: string, number: string, version: number, inline = false) => agreementPdf(`/employer/agreements/${id}/download`, `${number}-v${version}.pdf`, inline);
export const listMyEmploymentAgreements = async () => (await apiClient.get('/guard/employment-agreements')).data ?? [];
export const confirmMyEmploymentAgreement = async (id: string) => (await apiClient.patch(`/guard/employment-agreements/${id}/confirm`, { confirmation: true })).data;
export const downloadMyEmploymentAgreement = (id: string, number: string, version: number, inline = false) => agreementPdf(`/guard/employment-agreements/${id}/download`, `${number}-v${version}.pdf`, inline);
