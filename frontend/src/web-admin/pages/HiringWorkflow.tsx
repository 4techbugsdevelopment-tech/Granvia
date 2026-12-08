// Super Admin hiring observation (live: GET /admin/hiring)
import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Loader2, RefreshCw } from 'lucide-react';
import { PageHeader, Card, StatTile, Table, Pill } from './_adminUi';
import {
  getAdminHiring,
  getAdminHiringOptions,
  type AdminHiring,
  type AdminHiringFilters,
  type AdminHiringOptions,
} from '../../services/reportService';
import { getErrorMessage } from '../../services/apiErrors';

type FilterDraft = Required<Pick<AdminHiringFilters, 'employer_id' | 'company_id' | 'site_id' | 'status' | 'date_from' | 'date_to'>>;

const emptyFilters: FilterDraft = {
  employer_id: '',
  company_id: '',
  site_id: '',
  status: '',
  date_from: '',
  date_to: '',
};

const knownStatuses = ['hired', 'joined', 'leave_requested', 'completed', 'released'];

function label(value: string) {
  return value.replaceAll('_', ' ').replace(/\b\w/g, character => character.toUpperCase());
}

function statusTone(status: string): 'green' | 'red' | 'amber' | 'blue' | 'gray' {
  if (status === 'hired') return 'green';
  if (status === 'joined') return 'blue';
  if (status === 'leave_requested') return 'amber';
  if (/reject|not_hired/.test(status)) return 'red';
  return 'gray';
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--';
  return date.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function optionText(option: { label: string; status: string }) {
  return option.status && !['active', 'approved'].includes(option.status)
    ? `${option.label} (${label(option.status)})`
    : option.label;
}

export default function HiringWorkflow() {
  const [data, setData] = useState<AdminHiring | null>(null);
  const [options, setOptions] = useState<AdminHiringOptions>({ employers: [], companies: [], sites: [] });
  const [draft, setDraft] = useState<FilterDraft>(emptyFilters);
  const [filters, setFilters] = useState<FilterDraft>(emptyFilters);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState('25');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [optionsError, setOptionsError] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setOptionsError('');
    getAdminHiringOptions(controller.signal)
      .then(result => { if (!controller.signal.aborted) setOptions(result); })
      .catch(cause => { if (!controller.signal.aborted) setOptionsError(getErrorMessage(cause, 'Unable to load hiring filter choices.')); });
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();
    const params = Object.fromEntries(
      Object.entries({ ...filters, page: String(page), page_size: pageSize }).filter(([, value]) => value),
    ) as AdminHiringFilters;
    setLoading(true);
    setError('');
    getAdminHiring(params, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(cause => { if (!controller.signal.aborted) setError(getErrorMessage(cause, 'Unable to load hiring observation.')); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filters, page, pageSize, refresh]);

  const companyOptions = useMemo(
    () => options.companies.filter(company => !draft.employer_id || company.employer_id === draft.employer_id),
    [draft.employer_id, options.companies],
  );
  const companyIds = useMemo(() => new Set(companyOptions.map(company => company.id)), [companyOptions]);
  const siteOptions = useMemo(
    () => options.sites.filter(site => draft.company_id ? site.company_id === draft.company_id : companyIds.has(site.company_id)),
    [companyIds, draft.company_id, options.sites],
  );
  const statusOptions = useMemo(
    () => [...new Set([...knownStatuses, ...Object.keys(data?.status_counts ?? {})])],
    [data?.status_counts],
  );

  const change = (key: keyof FilterDraft, value: string) => setDraft(current => {
    const next = { ...current, [key]: value };
    if (key === 'employer_id') {
      next.company_id = '';
      next.site_id = '';
    }
    if (key === 'company_id') next.site_id = '';
    return next;
  });

  const apply = () => {
    setFilters({ ...draft });
    setPage(1);
  };

  const clear = () => {
    setDraft({ ...emptyFilters });
    setFilters({ ...emptyFilters });
    setPage(1);
  };

  const summary = data?.summary;
  const hires = data?.hires ?? [];
  const breakdown = data?.breakdown ?? [];

  return (
    <motion.div className="p-4 md:p-6" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
      <PageHeader
        title="Hiring Workflow"
        subtitle="Complete hiring observation by employer account, company, site and hiring date (IST)"
      />

      <Card className="mb-5">
        <form onSubmit={event => { event.preventDefault(); apply(); }} autoComplete="off">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-medium text-gray-600">
              Employer
              <select className="form-input mt-1" value={draft.employer_id} onChange={event => change('employer_id', event.target.value)}>
                <option value="">All employers</option>
                {options.employers.map(option => <option key={option.id} value={option.id}>{optionText(option)}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-gray-600">
              Company
              <select className="form-input mt-1" value={draft.company_id} onChange={event => change('company_id', event.target.value)}>
                <option value="">All companies</option>
                {companyOptions.map(option => <option key={option.id} value={option.id}>{optionText(option)}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-gray-600">
              Site
              <select className="form-input mt-1" value={draft.site_id} onChange={event => change('site_id', event.target.value)}>
                <option value="">All sites</option>
                {siteOptions.map(option => <option key={option.id} value={option.id}>{optionText(option)}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-gray-600">
              Current status
              <select className="form-input mt-1" value={draft.status} onChange={event => change('status', event.target.value)}>
                <option value="">All statuses</option>
                {statusOptions.map(status => <option key={status} value={status}>{label(status)}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-gray-600">
              Hired from
              <input className="form-input mt-1" type="date" value={draft.date_from} onChange={event => change('date_from', event.target.value)} />
            </label>
            <label className="text-xs font-medium text-gray-600">
              Hired through
              <input className="form-input mt-1" type="date" value={draft.date_to} onChange={event => change('date_to', event.target.value)} />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="submit" className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Apply filters</button>
            <button type="button" onClick={clear} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700">Clear</button>
            <button type="button" onClick={() => setRefresh(value => value + 1)} className="flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700">
              <RefreshCw size={15} /> Refresh
            </button>
            <span className="text-xs text-gray-500">Date filters use the first recorded Hired transition in Asia/Kolkata.</span>
          </div>
        </form>
      </Card>

      {optionsError && <div role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{optionsError}</div>}
      {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {loading && !data && (
        <div className="py-20 text-center text-gray-400">
          <Loader2 size={28} className="mx-auto mb-3 animate-spin opacity-60" />
          <p className="text-sm">Loading hiring observation...</p>
        </div>
      )}

      {data && (
        <div className={loading ? 'opacity-60' : ''}>
          {data.warnings.map(warning => (
            <div key={warning.code} className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{warning.message}</div>
          ))}

          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StatTile label="Hiring Records" value={String(summary?.total_hirings ?? 0)} color="#0f1e3c" sub="All matching hire events" />
            <StatTile label="Associates" value={String(summary?.associates ?? 0)} color="#1d4ed8" sub="Unique hired associates" />
            <StatTile label="Employers" value={String(summary?.employers ?? 0)} color="#7c3aed" sub="Employer accounts" />
            <StatTile label="Companies" value={String(summary?.companies ?? 0)} color="#0891b2" sub="Companies represented" />
            <StatTile label="Sites" value={String(summary?.sites ?? 0)} color="#166534" sub="Sites represented" />
            <StatTile label="Exact Hire Dates" value={String(summary?.recorded_hire_dates ?? 0)} color="#854d0e" sub={`${summary?.inferred_hire_dates ?? 0} legacy inferred`} />
          </div>

          <Card className="mb-6">
            <h2 className="mb-3 font-bold text-gray-900">Current status of matching hiring records</h2>
            <div className="flex flex-wrap gap-2">
              {Object.entries(data.status_counts).map(([status, count]) => (
                <div key={status} className="rounded-xl border border-gray-100 bg-gray-50 px-3 py-2 text-sm">
                  <span className="font-semibold text-gray-800">{label(status)}</span>
                  <span className="ml-2 text-gray-500">{count}</span>
                </div>
              ))}
              {!Object.keys(data.status_counts).length && <span className="text-sm text-gray-400">No matching hiring records.</span>}
            </div>
          </Card>

          <h2 className="mb-3 font-bold text-gray-900">Employer, company and site breakdown</h2>
          <div className="mb-6">
            <Table headers={['Employer', 'Company', 'Site', 'Hirings', 'Associates']}>
              {breakdown.map(row => (
                <tr key={`${row.employer_id ?? 'none'}-${row.company_id ?? 'none'}-${row.site_id ?? 'none'}`} className="border-b border-gray-50 hover:bg-gray-50/60">
                  <td className="px-4 py-3.5 text-sm font-semibold text-gray-900">{row.employer}</td>
                  <td className="px-4 py-3.5 text-sm text-gray-600">{row.company}</td>
                  <td className="px-4 py-3.5 text-sm text-gray-600">{row.site}</td>
                  <td className="px-4 py-3.5 text-sm font-semibold text-gray-900">{row.hiring_count}</td>
                  <td className="px-4 py-3.5 text-sm text-gray-600">{row.associates}</td>
                </tr>
              ))}
              {!breakdown.length && <tr><td colSpan={5} className="px-4 py-10 text-center text-sm text-gray-400">No hiring records match these filters.</td></tr>}
            </Table>
          </div>

          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-bold text-gray-900">Hiring records</h2>
              <p className="text-xs text-gray-500">One row per application that reached Hired, including later completed or released records.</p>
            </div>
            <label className="text-xs text-gray-600">
              Rows per page
              <select className="form-input ml-2 inline-block w-auto" value={pageSize} onChange={event => { setPageSize(event.target.value); setPage(1); }}>
                {['25', '50', '100'].map(value => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
          </div>
          <Table headers={['Associate', 'Employer', 'Company', 'Site', 'Job', 'Hired at', 'Applied at', 'Status', 'Date evidence']}>
            {hires.map(row => (
              <tr key={row.application_id} className="border-b border-gray-50 hover:bg-gray-50/60">
                <td className="px-4 py-3.5 text-sm font-semibold text-gray-900">{row.associate}</td>
                <td className="px-4 py-3.5 text-sm text-gray-600"><div>{row.employer}</div>{row.employer_email && <div className="text-xs text-gray-400">{row.employer_email}</div>}</td>
                <td className="px-4 py-3.5 text-sm text-gray-600">{row.company}</td>
                <td className="px-4 py-3.5 text-sm text-gray-600">{row.site}</td>
                <td className="px-4 py-3.5 text-sm text-gray-600">{row.job}</td>
                <td className="whitespace-nowrap px-4 py-3.5 text-xs text-gray-600">{formatDateTime(row.hired_at)}</td>
                <td className="whitespace-nowrap px-4 py-3.5 text-xs text-gray-500">{formatDateTime(row.applied_at)}</td>
                <td className="px-4 py-3.5"><Pill label={label(row.status)} tone={statusTone(row.status)} /></td>
                <td className="px-4 py-3.5"><Pill label={row.hire_date_source === 'recorded' ? 'Recorded' : 'Legacy inferred'} tone={row.hire_date_source === 'recorded' ? 'green' : 'amber'} /></td>
              </tr>
            ))}
            {!hires.length && <tr><td colSpan={9} className="px-4 py-10 text-center text-sm text-gray-400">No hiring records match these filters.</td></tr>}
          </Table>

          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-gray-600">
            <button className="rounded-lg border px-3 py-2 disabled:opacity-40" disabled={page <= 1 || loading} onClick={() => setPage(value => value - 1)}>Previous</button>
            <span>Page {page} of {Math.max(1, data.pagination.total_pages)} - {data.pagination.total} hiring records</span>
            <button className="rounded-lg border px-3 py-2 disabled:opacity-40" disabled={page >= data.pagination.total_pages || loading} onClick={() => setPage(value => value + 1)}>Next</button>
          </div>
        </div>
      )}
    </motion.div>
  );
}
