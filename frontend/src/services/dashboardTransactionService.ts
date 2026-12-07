import { apiClient } from '../lib/apiClient';

export type DashboardTransaction = {
  id: string;
  ledger: 'employer_wallet' | 'associate_wallet';
  transaction_type: string;
  amount: string;
  status: string;
  source: string | null;
  purpose: string | null;
  reference_type: string | null;
  reference_id: string | null;
  employer_id: string | null;
  employer_name: string | null;
  related_user_id: string | null;
  related_user_name: string | null;
  related_user_type: 'employer' | 'associate';
  created_at: string;
};

export type DashboardTransactionResponse = {
  items: DashboardTransaction[];
  pagination: { page: number; page_size: number; total: number; total_pages: number };
  summary: { total_transactions: number; by_type: Record<string, { count: number; amount: string }> };
  filters: { user_types: string[]; transaction_types: string[] };
};

export type DashboardTransactionFilters = Partial<{
  date_from: string;
  date_to: string;
  user_type: string;
  transaction_type: string;
  status: string;
  source: string;
  page: number;
  page_size: number;
}>;

export async function getDashboardTransactions(role: 'admin' | 'employer', params: DashboardTransactionFilters) {
  const path = role === 'admin' ? '/admin/dashboard/transactions' : '/employer/dashboard/transactions';
  const { data } = await apiClient.get<DashboardTransactionResponse>(path, { params });
  return data;
}
