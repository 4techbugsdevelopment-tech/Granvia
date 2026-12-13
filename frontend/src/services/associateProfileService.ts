import { apiClient } from '../lib/apiClient';

export type AssociateProfile = {
  personal: Record<string, any>;
  employment: { status: string; current_job: Record<string, any> | null; applications: Array<Record<string, any>> };
  attendance: {
    summary: { total_records: number; total_attendance_days: number; present_days: number; absent_days: number | null; total_working_hours: number; absent_days_note?: string | null };
    records: Array<Record<string, any>>;
  };
  documents: Array<Record<string, any>>;
  interviews: Array<Record<string, any>>;
  salary: { summary: { payroll_results: number; finalized_results: number; finalized_net_total: string; completed_wallet_payouts: number }; payroll_results: Array<Record<string, any>> };
  scope: { employer_restricted: boolean; employer_user_id: string | null };
};

export async function getAssociateProfile(role: 'admin' | 'employer', guardUserId: string, params?: { date_from?: string; date_to?: string }) {
  const path = role === 'admin' ? `/admin/guards/${guardUserId}/profile` : `/employer/associates/${guardUserId}/profile`;
  const { data } = await apiClient.get<AssociateProfile>(path, { params });
  return data;
}

export async function emailAssociateDocument(role: 'admin' | 'employer', documentId: string, recipientEmail: string) {
  const prefix = role === 'admin' ? '/admin' : '/employer';
  const { data } = await apiClient.post(`${prefix}/guard-documents/${documentId}/email`, { recipient_email: recipientEmail });
  return data as { message: string; message_id?: string };
}
