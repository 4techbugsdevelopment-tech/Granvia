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

export async function getEmployerDashboardOverview(): Promise<{ sites: DashboardSite[]; activities: DashboardActivity[] }> {
  const { data } = await apiClient.get('/employer/dashboard/overview');
  return data;
}

export async function getAdminDashboardOverview(): Promise<{ sites: DashboardSite[] }> {
  const { data } = await apiClient.get('/admin/dashboard/overview');
  return data;
}
