import { apiClient } from '../lib/apiClient';

export type DashboardSite = {
  id: string;
  company_id: string;
  employer_id: string | null;
  site_name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
  status: string;
  location_verification_status: string;
  company_name: string;
  company_status: string | null;
  employer_name: string;
  allocated_associate_count: number;
  has_valid_coordinates: boolean;
};

export type DashboardActivity = {
  id: string;
  type: 'job' | 'hire' | 'application' | 'interview' | 'attendance' | 'site' | 'company';
  description: string;
  occurred_at: string;
  associated_user: string | null;
  status: string;
  destination: { page: string; record_id: string };
};

export type DashboardOverview = {
  sites: DashboardSite[];
  activities: DashboardActivity[];
  metrics: {
    total_associates: number;
    active_associates: number;
    organizations: number;
    jobs_posted: number;
    open_positions: number;
    attendance_today: number;
    applications: number;
    pending_approvals: number;
  };
  area_stats: Array<{ city: string; associates: number; jobs: number }>;
  associate_status: {
    active: number;
    blocked: number;
    fully_verified: number;
    pending_verification: number;
  };
};

export async function getEmployerDashboardOverview(): Promise<DashboardOverview> {
  const { data } = await apiClient.get('/employer/dashboard/overview');
  return data;
}

export async function getAdminDashboardOverview(): Promise<DashboardOverview> {
  const { data } = await apiClient.get('/admin/dashboard/overview');
  return data;
}
