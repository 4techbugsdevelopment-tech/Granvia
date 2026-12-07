import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import CurrencyAmount from '../currency/CurrencyAmount';
import { getDashboardTransactions, type DashboardTransactionFilters, type DashboardTransactionResponse } from '../../services/dashboardTransactionService';

type Props = {
  role: 'admin' | 'employer';
  onOpenUser?: (type: 'employer' | 'associate', id: string) => void;
};

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const iso = (date: Date) => date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

function presetRange(preset: string) {
  const now = new Date();
  if (preset === 'today') return { date_from: today(), date_to: today() };
  if (preset === 'week') {
    const day = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Asia/Kolkata' }).format(now);
    const offset = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(day);
    const from = new Date(now); from.setDate(now.getDate() - Math.max(0, offset));
    return { date_from: iso(from), date_to: today() };
  }
  if (preset === 'month') return { date_from: `${today().slice(0, 7)}-01`, date_to: today() };
  return { date_from: '', date_to: '' };
}

export default function DashboardTransactions({ role, onOpenUser }: Props) {
  const [data, setData] = useState<DashboardTransactionResponse | null>(null);
  const [filters, setFilters] = useState<DashboardTransactionFilters>({ ...presetRange('today'), page: 1, page_size: 10 });
  const [preset, setPreset] = useState('today');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const params = useMemo(() => Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== '' && value != null)), [filters]);

  const load = useCallback(() => {
    setLoading(true); setError('');
    getDashboardTransactions(role, params)
      .then(setData)
      .catch(cause => setError(cause?.response?.data?.message || cause.message || 'Unable to load transactions.'))
      .finally(() => setLoading(false));
  }, [role, params]);
  useEffect(() => { load(); }, [load]);

  const choosePreset = (value: string) => {
    setPreset(value);
    if (value !== 'custom') setFilters(current => ({ ...current, ...presetRange(value), page: 1 }));
  };
  const change = (key: keyof DashboardTransactionFilters, value: string | number) => setFilters(current => ({ ...current, [key]: value, page: key === 'page' ? Number(value) : 1 }));
  const reset = () => { setPreset('today'); setFilters({ ...presetRange('today'), page: 1, page_size: 10 }); };

  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm" aria-labelledby={`${role}-dashboard-transactions`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 id={`${role}-dashboard-transactions`} className="font-bold text-gray-900">Transactions</h2><p className="text-xs text-gray-500">Existing wallet-ledger entries only</p></div>
        <button type="button" onClick={load} disabled={loading} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold text-slate-600 disabled:opacity-50"><RefreshCw size={13} className={loading ? 'animate-spin' : ''}/>Refresh</button>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-6">
        <select aria-label="Date period" value={preset} onChange={event => choosePreset(event.target.value)} className="form-input"><option value="today">Today</option><option value="week">This Week</option><option value="month">This Month</option><option value="custom">Custom Range</option></select>
        <input aria-label="From date" type="date" value={filters.date_from || ''} onChange={event => { setPreset('custom'); change('date_from', event.target.value); }} className="form-input" />
        <input aria-label="To date" type="date" value={filters.date_to || ''} onChange={event => { setPreset('custom'); change('date_to', event.target.value); }} className="form-input" />
        <select aria-label="Related user type" value={filters.user_type || ''} onChange={event => change('user_type', event.target.value)} className="form-input"><option value="">All user types</option><option value="associate">Associates</option><option value="employer">Employers</option></select>
        <select aria-label="Transaction type" value={filters.transaction_type || ''} onChange={event => change('transaction_type', event.target.value)} className="form-input"><option value="">All transaction types</option>{data?.filters.transaction_types.map(type => <option key={type} value={type}>{type.split('_').join(' ')}</option>)}</select>
        <button type="button" onClick={reset} className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700">Reset</button>
      </div>
      {data && <div className="mt-4 flex flex-wrap gap-2 text-xs">{Object.entries(data.summary.by_type).map(([type, value]) => <span key={type} className="rounded-full bg-slate-100 px-3 py-1.5 text-slate-700"><b className="capitalize">{type.split('_').join(' ')}</b>: {value.count} · <CurrencyAmount value={value.amount}/></span>)}</div>}
      {error && <div className="mt-4 flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"><AlertCircle size={15}/>{error}</div>}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[760px] text-left"><thead><tr className="border-b bg-slate-50 text-xs uppercase text-slate-500"><th className="px-3 py-2">Date</th><th className="px-3 py-2">Related User</th><th className="px-3 py-2">Role</th><th className="px-3 py-2">Type</th><th className="px-3 py-2">Amount</th><th className="px-3 py-2">Source</th><th className="px-3 py-2">Status</th></tr></thead>
          <tbody>{data?.items.map(row => <tr key={`${row.ledger}-${row.id}`} className="border-b text-sm text-slate-700"><td className="px-3 py-3 whitespace-nowrap">{new Date(row.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</td><td className="px-3 py-3">{row.related_user_id && onOpenUser ? <button type="button" className="font-semibold text-blue-700 hover:underline" onClick={() => onOpenUser(row.related_user_type, row.related_user_id!)}>{row.related_user_name || row.related_user_id}</button> : row.related_user_name || '--'}</td><td className="px-3 py-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${row.related_user_type === 'associate' ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-800'}`}>{row.related_user_type === 'associate' ? 'Associate' : 'Employer'}</span></td><td className="px-3 py-3 capitalize">{row.transaction_type.split('_').join(' ')}</td><td className="px-3 py-3 font-semibold"><CurrencyAmount value={row.amount}/></td><td className="px-3 py-3">{(row.source || row.reference_type || '--').split('_').join(' ')}</td><td className="px-3 py-3 capitalize">{row.status.split('_').join(' ')}</td></tr>)}</tbody>
        </table>
        {!loading && !data?.items.length && !error && <p className="py-8 text-center text-sm text-slate-400">No transactions match the selected filters.</p>}
        {loading && <p className="py-8 text-center text-sm text-slate-400">Loading transactions…</p>}
      </div>
      {data && data.pagination.total_pages > 1 && <div className="mt-4 flex items-center justify-between text-sm"><span className="text-slate-500">Page {data.pagination.page} of {data.pagination.total_pages} · {data.pagination.total} entries</span><div className="flex gap-2"><button aria-label="Previous page" disabled={data.pagination.page <= 1 || loading} onClick={() => change('page', data.pagination.page - 1)} className="rounded-lg border p-2 disabled:opacity-40"><ChevronLeft size={15}/></button><button aria-label="Next page" disabled={data.pagination.page >= data.pagination.total_pages || loading} onClick={() => change('page', data.pagination.page + 1)} className="rounded-lg border p-2 disabled:opacity-40"><ChevronRight size={15}/></button></div></div>}
      <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500"><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-blue-500"/>Associate</span><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-amber-500"/>Employer</span><span>Role labels remain visible in the table.</span></div>
    </section>
  );
}
