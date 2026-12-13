import { apiClient } from '../lib/apiClient';
import type { InterviewAuditEvent, InterviewRequestRecord } from './hiringService';

export type DiscoveryFilters = {
  company_id: string;
  site_id?: string;
  job_id?: string;
  search?: string;
  radius_km: number;
  designation?: string;
  category?: string;
  skill?: string;
  location?: string;
  availability?: 'available' | 'Daily' | 'Weekly' | 'Regular';
  verification_status?: 'pending' | 'verified' | 'rejected';
};

export type DiscoveryAvailabilitySlot = {
  id?: string;
  duration_hours: number;
  frequency: string;
  days: string[];
  start_time: string;
};

export type DiscoveryAssociate = {
  user_id: string;
  employee_id: string;
  full_name: string;
  designation: string | null;
  designation_label: string | null;
  category: string | null;
  city: string | null;
  state: string | null;
  skills: string[];
  languages: string[];
  experience: string | null;
  qualification: string | null;
  verification_status: string;
  aadhaar_status: string;
  police_verification_status: string;
  avatar_url: string | null;
  availability: DiscoveryAvailabilitySlot[];
  has_valid_coordinates: boolean;
  map_latitude: number | null;
  map_longitude: number | null;
  distance_km: number | null;
  interview_request: Partial<InterviewRequestRecord> | null;
  interview_requests?: Array<Partial<InterviewRequestRecord>>;
  application: { id: string; guard_user_id: string; job_id: string; status: string } | null;
};

export type DiscoveryCoordinateSummary = {
  total_matching: number;
  mapped_count: number;
  unmapped_count: number;
  excluded_missing_coordinates_count: number;
};

export type DiscoveryFilterOptions = {
  sites: Array<{ id: string; site_name: string; city: string | null; state: string | null; has_valid_coordinates: boolean }>;
  jobs: Array<{ id: string; title: string; guard_type: string | null; category: string | null; status: string }>;
  designations: Array<{ code: string; name: string }>;
  skills: string[];
  availability_frequencies: string[];
};

export type DiscoveryResponse = {
  associates: DiscoveryAssociate[];
  search_origin: { site_id: string; site_name: string; latitude: number; longitude: number; city?: string | null; state?: string | null } | null;
  radius_km: number;
  coordinate_summary?: DiscoveryCoordinateSummary;
  filter_options?: DiscoveryFilterOptions;
};

export type DiscoveryProfileResponse = {
  associate: {
    user_id: string;
    employee_id: string;
    full_name: string;
    designation: string | null;
    designation_label: string | null;
    category: string | null;
    city: string | null;
    state: string | null;
    avatar_url: string | null;
    skills: string[];
    languages: string[];
    experience: string | null;
    qualification: string | null;
    verification_status: string;
    aadhaar_status: string;
    police_verification_status: string;
    availability: DiscoveryAvailabilitySlot[];
    has_company_application: boolean;
    can_reveal_contact: boolean;
  };
  employment_history: Array<{
    id: string;
    is_own_company: boolean;
    employer_label: string;
    status: string;
    applied_at: string;
    reviewed_at: string | null;
    designation: string | null;
    start_date: string | null;
    end_date: string | null;
    job: {
      title: string;
      guard_type: string | null;
      start_date: string | null;
      end_date: string | null;
      company: { company_name: string } | null;
      site: { site_name: string } | null;
    } | null;
  }>;
  documents: Array<{
    id: string;
    document_type: string;
    status: string;
    reviewed_at: string | null;
    created_at: string;
    download_url: string | null;
    download_restricted_reason: string | null;
  }>;
  interview_history: Array<{
    id: string;
    job_id: string | null;
    job?: { id: string; title: string } | null;
    request_type: string;
    preferred_date: string | null;
    preferred_time: string | null;
    scheduled_at: string | null;
    status: string;
    outcome: string | null;
    feedback: string | null;
    created_at: string;
    audit_events?: InterviewAuditEvent[];
  }>;
};

export type DiscoveryContactResponse = {
  mobile: string;
  tel_url: string;
};

export async function discoverAssociates(filters: DiscoveryFilters, managedCompanyMode = false): Promise<DiscoveryResponse> {
  const url = managedCompanyMode
    ? `/managed-companies/${filters.company_id}/hr/associates/discover`
    : '/employer/associates/discover';
  const params = managedCompanyMode
    ? (({ company_id: _companyId, ...rest }) => rest)(filters)
    : filters;
  const { data } = await apiClient.get(url, { params });
  return data;
}

export async function getDiscoveryProfile(guardUserId: string, companyId: string, managedCompanyMode = false): Promise<DiscoveryProfileResponse> {
  const url = managedCompanyMode
    ? `/managed-companies/${companyId}/hr/associates/${guardUserId}/discovery-profile`
    : `/employer/associates/${guardUserId}/discovery-profile`;
  const { data } = await apiClient.get(url, { params: managedCompanyMode ? undefined : { company_id: companyId } });
  return data;
}

export async function getAssociateContact(guardUserId: string, companyId: string, managedCompanyMode = false): Promise<DiscoveryContactResponse> {
  const url = managedCompanyMode
    ? `/managed-companies/${companyId}/hr/associates/${guardUserId}/contact`
    : `/employer/associates/${guardUserId}/contact`;
  const { data } = await apiClient.get(url, { params: managedCompanyMode ? undefined : { company_id: companyId } });
  return data;
}
