import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle, Download, FileText, MapPin, Phone, Search, ShieldCheck, X } from 'lucide-react';
import MapView from '../components/map/MapView';
import type { MapMarker } from '../components/map/types';
import {
  discoverAssociates,
  getAssociateContact,
  getDiscoveryProfile,
  type DiscoveryAssociate,
  type DiscoveryContactResponse,
  type DiscoveryCoordinateSummary,
  type DiscoveryFilterOptions,
  type DiscoveryProfileResponse,
} from '../services/associateDiscoveryService';
import { createInterviewRequest, updateInterviewRequest, type InterviewRequestType } from '../services/hiringService';
import { getErrorMessage } from '../services/apiErrors';

const ACTIVE_INTERVIEWS = new Set(['requested', 'pending', 'accepted', 'scheduled']);
const INDIA = { lat: 22.9734, lng: 78.6569 };
const REQUEST_TYPES: InterviewRequestType[] = ['Phone Call', 'Video Interview', 'Offline Interview'];

function formatLabel(value: string | null | undefined, fallback = 'Not specified') {
  if (!value) return fallback;
  return String(value).split('_').join(' ');
}

function statusBadgeTone(status: string | null | undefined) {
  const normalized = String(status ?? '').toLowerCase();
  if (normalized === 'verified' || normalized === 'accepted' || normalized === 'completed') return 'bg-green-50 text-green-700 border-green-200';
  if (normalized === 'rejected' || normalized === 'cancelled') return 'bg-red-50 text-red-700 border-red-200';
  if (normalized === 'scheduled') return 'bg-blue-50 text-blue-700 border-blue-200';
  return 'bg-amber-50 text-amber-800 border-amber-200';
}

function AssociateAvatar({ avatarUrl, name, sizeClass = 'h-12 w-12 rounded-2xl' }: { avatarUrl: string | null | undefined; name: string; sizeClass?: string }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [avatarUrl]);
  return (
    <div className={`grid shrink-0 place-items-center overflow-hidden bg-slate-900 font-bold text-white ${sizeClass}`}>
      {avatarUrl && !broken
        ? <img src={avatarUrl} alt={name} className="h-full w-full object-cover" onError={() => setBroken(true)} />
        : <span>{(name || 'A').charAt(0).toUpperCase()}</span>}
    </div>
  );
}

export default function AvailableGuardsPage({ company, managedCompanyMode = false }: { company: any; managedCompanyMode?: boolean }) {
  const [associates, setAssociates] = useState<DiscoveryAssociate[]>([]);
  const [filterOptions, setFilterOptions] = useState<DiscoveryFilterOptions>({ sites: [], jobs: [], designations: [], skills: [], availability_frequencies: ['Daily', 'Weekly', 'Regular'] });
  const [coordSummary, setCoordSummary] = useState<DiscoveryCoordinateSummary>({ total_matching: 0, mapped_count: 0, unmapped_count: 0, excluded_missing_coordinates_count: 0 });
  const [search, setSearch] = useState('');
  const [radius, setRadius] = useState(25);
  const [siteId, setSiteId] = useState('');
  const [jobId, setJobId] = useState('');
  const [designation, setDesignation] = useState('');
  const [skill, setSkill] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [availability, setAvailability] = useState<'available' | 'Daily' | 'Weekly' | 'Regular'>('available');
  const [verification, setVerification] = useState('');
  const [customRadius, setCustomRadius] = useState(false);
  const [origin, setOrigin] = useState<{ site_id: string; site_name: string; latitude: number; longitude: number } | null>(null);
  const [selected, setSelected] = useState<DiscoveryAssociate | null>(null);
  const [profile, setProfile] = useState<DiscoveryProfileResponse | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [revealedContact, setRevealedContact] = useState<DiscoveryContactResponse | null>(null);
  const [requestType, setRequestType] = useState<InterviewRequestType>('Offline Interview');
  const [scheduledAt, setScheduledAt] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [preferredTime, setPreferredTime] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = async (preserveUserId?: string) => {
    setLoading(true);
    setError('');
    try {
      const data = await discoverAssociates({
        company_id: company.id,
        site_id: siteId || undefined,
        job_id: jobId || undefined,
        search: search || undefined,
        designation: designation || undefined,
        skill: skill || undefined,
        location: locationFilter || undefined,
        availability,
        verification_status: (verification as 'pending' | 'verified' | 'rejected') || undefined,
        radius_km: radius,
      }, managedCompanyMode);
      const rows = data.associates ?? [];
      setAssociates(rows);
      setOrigin(data.search_origin);
      if (data.filter_options) setFilterOptions(data.filter_options);
      if (data.coordinate_summary) setCoordSummary(data.coordinate_summary);
      if (preserveUserId) {
        const refreshed = rows.find(row => row.user_id === preserveUserId) ?? null;
        setSelected(refreshed);
      }
    } catch (cause) {
      setError(getErrorMessage(cause, 'Unable to load available Associates.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => void load(selected?.user_id), 250);
    return () => window.clearTimeout(timer);
  }, [company.id, siteId, jobId, search, designation, skill, locationFilter, availability, verification, radius, managedCompanyMode]);

  const markers: MapMarker[] = useMemo(() => {
    const list: MapMarker[] = associates
      .filter(row => row.map_latitude != null && row.map_longitude != null)
      .map(row => ({
        id: row.user_id,
        position: { lat: Number(row.map_latitude), lng: Number(row.map_longitude) },
        title: row.full_name,
        subtitle: `${row.employee_id} · ${row.designation_label ?? row.designation ?? 'Associate'}${row.distance_km != null ? ` · ${row.distance_km} km` : ''}`,
        type: 'guard',
        data: row,
      }));
    if (origin) {
      list.unshift({
        id: `site-${origin.site_id}`,
        position: { lat: Number(origin.latitude), lng: Number(origin.longitude) },
        title: origin.site_name,
        subtitle: 'Search origin',
        type: 'site',
      });
    }
    return list;
  }, [associates, origin]);

  const center = origin ? { lat: Number(origin.latitude), lng: Number(origin.longitude) } : markers[0]?.position ?? INDIA;
  const selectedJob = filterOptions.jobs.find(row => row.id === jobId);
  const currentRequest = selected?.interview_request ?? null;
  const currentRequestStatus = String(currentRequest?.status ?? '').toLowerCase();
  const activeRequest = Boolean(currentRequest && ACTIVE_INTERVIEWS.has(currentRequestStatus));
  const canCancelCurrentRequest = Boolean(currentRequest && currentRequest.id && ['requested', 'pending', 'accepted', 'scheduled'].includes(currentRequestStatus));

  const openProfile = async (associate: DiscoveryAssociate) => {
    setSelected(associate);
    setProfile(null);
    setRevealedContact(null);
    setError('');
    setNotice('');
    setProfileLoading(true);
    try {
      setProfile(await getDiscoveryProfile(associate.user_id, company.id, managedCompanyMode));
    } catch (cause) {
      setError(getErrorMessage(cause, 'Unable to load Associate profile.'));
    } finally {
      setProfileLoading(false);
    }
  };

  const requestInterview = async () => {
    if (!selected || (!scheduledAt && !preferredDate)) return;
    setBusy('request');
    setError('');
    setNotice('');
    try {
      await createInterviewRequest({
        guard_user_id: selected.user_id,
        company_id: company.id,
        job_id: jobId || null,
        request_type: requestType,
        scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null,
        preferred_date: preferredDate || null,
        preferred_time: preferredTime || null,
        message: message || `Interview request from ${company.company_name}.`,
      }, managedCompanyMode ? company.id : undefined);
      await load(selected.user_id);
      setProfile(await getDiscoveryProfile(selected.user_id, company.id, managedCompanyMode));
      setNotice('Interview request sent.');
      setScheduledAt('');
      setPreferredDate('');
      setPreferredTime('');
      setMessage('');
    } catch (cause) {
      setError(getErrorMessage(cause, 'Unable to request interview.'));
    } finally {
      setBusy('');
    }
  };

  const cancelRequest = async () => {
    if (!selected || !currentRequest?.id) return;
    setBusy('cancel');
    setError('');
    setNotice('');
    try {
      await updateInterviewRequest(currentRequest.id, { status: 'cancelled' }, managedCompanyMode ? company.id : undefined);
      await load(selected.user_id);
      setProfile(await getDiscoveryProfile(selected.user_id, company.id, managedCompanyMode));
      setRevealedContact(null);
      setNotice('Interview request cancelled.');
    } catch (cause) {
      setError(getErrorMessage(cause, 'Unable to cancel interview request.'));
    } finally {
      setBusy('');
    }
  };

  const revealContact = async () => {
    if (!selected) return;
    setBusy('contact');
    setError('');
    try {
      const contact = await getAssociateContact(selected.user_id, company.id, managedCompanyMode);
      setRevealedContact(contact);
    } catch (cause) {
      setError(getErrorMessage(cause, 'Create an interview request before revealing Associate phone details.'));
    } finally {
      setBusy('');
    }
  };

  const skillOptions = useMemo(() => {
    const merged = new Set(filterOptions.skills);
    if (skill) merged.add(skill);
    return [...merged].sort();
  }, [filterOptions.skills, skill]);

  return (
    <motion.div className="max-w-6xl p-4 md:p-6" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-[#0f1e3c]">Available Associates</h1>
        <p className="mt-1 text-sm text-gray-500">Eligible Associates who have actively published availability and hold no active employment assignment. Map pins use privacy-reduced profile coordinates.</p>
      </div>

      {error && <div role="alert" className="mb-4 flex items-center gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700"><AlertCircle size={16} className="shrink-0" />{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-xl bg-green-50 p-3 text-sm text-green-800">{notice}</div>}

      <section className="mb-5 grid gap-3 rounded-2xl bg-white p-4 shadow-sm md:grid-cols-3 lg:grid-cols-5">
        <label className="relative lg:col-span-2">
          <Search className="absolute left-3 top-9 text-gray-400" size={15} />
          <span className="form-label">Search (Name, GREMP ID, City, Skill)</span>
          <input className="form-input mt-1 pl-9" value={search} onChange={event => setSearch(event.target.value)} placeholder="Name, GREMP001, city or skill" />
        </label>
        <Filter label="Site / origin" value={siteId} onChange={setSiteId} options={filterOptions.sites.map(row => ({ value: row.id, label: row.has_valid_coordinates ? row.site_name : `${row.site_name} (No map pin)` }))} />
        <Filter label="Job" value={jobId} onChange={setJobId} options={filterOptions.jobs.map(row => ({ value: row.id, label: row.title }))} />
        <Filter label="Designation / Category" value={designation} onChange={setDesignation} options={filterOptions.designations.map(row => ({ value: row.code, label: row.name }))} />
        <Filter label="Skill" value={skill} onChange={setSkill} options={skillOptions.map(value => ({ value, label: value }))} />
        <label>
          <span className="form-label">Location (City / State)</span>
          <input className="form-input mt-1" value={locationFilter} onChange={event => setLocationFilter(event.target.value)} placeholder="City or state" />
        </label>
        <Filter label="Availability" value={availability} onChange={value => setAvailability((value || 'available') as typeof availability)} includeAll={false} options={[{ value: 'available', label: 'All Available' }, { value: 'Regular', label: 'Regular' }, { value: 'Weekly', label: 'Weekly' }, { value: 'Daily', label: 'Daily' }]} />
        <Filter label="Verification" value={verification} onChange={setVerification} options={[{ value: 'verified', label: 'Verified' }, { value: 'pending', label: 'Pending' }, { value: 'rejected', label: 'Rejected' }]} />
        <label>
          <span className="form-label">Radius</span>
          <select className="form-input mt-1" value={customRadius ? 'custom' : radius} onChange={event => { if (event.target.value === 'custom') setCustomRadius(true); else { setCustomRadius(false); setRadius(Number(event.target.value)); } }}>
            {[5, 10, 25, 50].map(value => <option key={value} value={value}>{value} km</option>)}
            <option value="custom">Custom</option>
          </select>
        </label>
        {customRadius && (
          <label>
            <span className="form-label">Custom km (1–100)</span>
            <input type="number" min={1} max={100} className="form-input mt-1" value={radius} onChange={event => setRadius(Math.min(100, Math.max(1, Number(event.target.value) || 1)))} />
          </label>
        )}
      </section>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>{coordSummary.total_matching} matching Associate{coordSummary.total_matching === 1 ? '' : 's'} · {coordSummary.mapped_count} shown on map</span>
        <div className="flex flex-wrap gap-3">
          {coordSummary.unmapped_count > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-800">{coordSummary.unmapped_count} without usable coordinates</span>}
          {coordSummary.excluded_missing_coordinates_count > 0 && <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">{coordSummary.excluded_missing_coordinates_count} excluded from radius search (missing coordinates)</span>}
        </div>
      </div>

      <div className="mb-5 h-80 overflow-hidden rounded-2xl border bg-white">
        <MapView
          center={center}
          zoom={origin ? 11 : 5}
          markers={markers}
          onMarkerClick={marker => {
            const row = associates.find(item => item.user_id === marker.id);
            if (row) void openProfile(row);
          }}
        />
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-gray-400">Loading available Associates…</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {associates.map(row => {
            const isSelected = selected?.user_id === row.user_id;
            return (
              <article key={row.user_id} className={`rounded-2xl bg-white p-5 shadow-sm transition ${isSelected ? 'ring-2 ring-slate-900' : ''}`}>
                <div className="flex items-start gap-3">
                  <AssociateAvatar avatarUrl={row.avatar_url} name={row.full_name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <b className="truncate">{row.full_name}</b>
                      {row.verification_status === 'verified' && <ShieldCheck size={15} className="shrink-0 text-green-700" />}
                    </div>
                    <p className="font-mono text-xs text-blue-700">{row.employee_id}</p>
                    <p className="mt-1 text-xs text-gray-500">
                      {row.designation_label ?? row.designation ?? 'Associate'} · {row.city || row.state ? [row.city, row.state].filter(Boolean).join(', ') : 'Location restricted'}
                      {row.distance_km != null ? ` · ${row.distance_km} km` : ''}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  {(row.skills ?? []).slice(0, 5).map((value: string) => <span key={value} className="rounded bg-blue-50 px-2 py-1 text-xs text-blue-700">{value}</span>)}
                </div>
                {!row.has_valid_coordinates && <p className="mt-2 flex items-center gap-1 text-[11px] text-amber-700"><MapPin size={12} />No map coordinates on profile</p>}
                {row.interview_request && (
                  <p className="mt-3 text-xs font-semibold capitalize text-amber-700">
                    Interview ({selectedJob ? selectedJob.title : 'General'}): {formatLabel(row.interview_request.status)}
                  </p>
                )}
                <button onClick={() => void openProfile(row)} className="mt-4 w-full rounded-xl bg-slate-100 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-200">
                  View profile
                </button>
              </article>
            );
          })}
          {associates.length === 0 && <p className="col-span-full py-10 text-center text-sm text-gray-400">No eligible Associates match these filters.</p>}
        </div>
      )}

      <AnimatePresence>
        {selected && (
          <motion.div className="fixed inset-0 z-[90] grid place-items-center bg-black/45 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSelected(null)}>
            <motion.div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl" initial={{ scale: 0.97 }} animate={{ scale: 1 }} onClick={event => event.stopPropagation()}>
              <header className="flex items-start justify-between gap-4 bg-slate-900 p-5 text-white">
                <div className="flex items-center gap-3 min-w-0">
                  <AssociateAvatar avatarUrl={profile?.associate.avatar_url ?? selected.avatar_url} name={selected.full_name} sizeClass="h-14 w-14 rounded-2xl border border-white/20" />
                  <div className="min-w-0">
                    <h2 className="truncate text-xl font-bold">{selected.full_name}</h2>
                    <p className="font-mono text-sm text-blue-200">{selected.employee_id}</p>
                    <p className="text-xs text-slate-300">
                      {profile?.associate.designation_label ?? selected.designation_label ?? selected.designation ?? 'Associate'}
                      {(profile?.associate.city || profile?.associate.state || selected.city || selected.state)
                        ? ` · ${[profile?.associate.city ?? selected.city, profile?.associate.state ?? selected.state].filter(Boolean).join(', ')}`
                        : ''}
                    </p>
                  </div>
                </div>
                <button type="button" aria-label="Close Associate profile" onClick={() => setSelected(null)} className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white"><X /></button>
              </header>

              <div className="space-y-5 p-5">
                {profileLoading ? (
                  <p className="py-6 text-center text-sm text-gray-400">Loading profile…</p>
                ) : profile ? (
                  <>
                    <div className="flex flex-wrap gap-2">
                      <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold capitalize ${statusBadgeTone(profile.associate.verification_status)}`}>Profile: {formatLabel(profile.associate.verification_status)}</span>
                      <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold capitalize ${statusBadgeTone(profile.associate.aadhaar_status)}`}>Aadhaar: {formatLabel(profile.associate.aadhaar_status)}</span>
                      <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold capitalize ${statusBadgeTone(profile.associate.police_verification_status)}`}>Police: {formatLabel(profile.associate.police_verification_status)}</span>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <Info label="Designation" value={profile.associate.designation_label ?? profile.associate.designation} />
                      <Info label="Experience" value={profile.associate.experience} />
                      <Info label="Qualification" value={profile.associate.qualification} />
                      <Info label="City & State" value={[profile.associate.city, profile.associate.state].filter(Boolean).join(', ') || null} />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <b className="text-sm text-slate-800">Skills</b>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {profile.associate.skills?.length
                            ? profile.associate.skills.map(value => <span key={value} className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">{value}</span>)
                            : <p className="text-sm text-gray-400">Not provided</p>}
                        </div>
                      </div>
                      <div>
                        <b className="text-sm text-slate-800">Languages</b>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {profile.associate.languages?.length
                            ? profile.associate.languages.map(value => <span key={value} className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">{value}</span>)
                            : <p className="text-sm text-gray-400">Not provided</p>}
                        </div>
                      </div>
                    </div>

                    <div>
                      <b className="text-sm text-slate-800">Published Availability</b>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {profile.associate.availability?.length ? profile.associate.availability.map((slot, index) => (
                          <div key={slot.id ?? index} className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
                            <b>{slot.frequency}</b> · {slot.duration_hours}h from {slot.start_time} ({slot.days.join(', ')})
                          </div>
                        )) : <p className="text-sm text-gray-400">No active availability schedule.</p>}
                      </div>
                    </div>

                    <div>
                      <b className="text-sm text-slate-800">Employment & Assignment History</b>
                      <div className="mt-2 space-y-2">
                        {profile.employment_history?.map(item => (
                          <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-sm">
                            <div>
                              <b>{item.job?.title ?? formatLabel(item.designation, 'Assignment')}</b>
                              <p className="text-xs text-gray-500">
                                {item.employer_label}
                                {item.is_own_company && item.job?.site?.site_name ? ` · ${item.job.site.site_name}` : ''}
                                {item.start_date ? ` · ${new Date(item.start_date).toLocaleDateString('en-IN')}` : ''}
                                {item.end_date ? ` – ${new Date(item.end_date).toLocaleDateString('en-IN')}` : ''}
                              </p>
                            </div>
                            <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">{formatLabel(item.status)}</span>
                          </div>
                        ))}
                        {!profile.employment_history?.length && <p className="text-sm text-gray-400">No recorded employment history.</p>}
                      </div>
                    </div>

                    <div>
                      <b className="text-sm text-slate-800">Verification Documents</b>
                      <div className="mt-2 space-y-2">
                        {profile.documents?.length ? profile.documents.map(doc => (
                          <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 text-xs">
                            <div className="flex items-center gap-2">
                              <FileText size={14} className="text-slate-400" />
                              <span className="font-semibold capitalize text-slate-800">{formatLabel(doc.document_type)}</span>
                              <span className={`rounded-full border px-2 py-0.5 capitalize ${statusBadgeTone(doc.status)}`}>{formatLabel(doc.status)}</span>
                            </div>
                            {doc.download_url ? (
                              <a href={doc.download_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline">
                                <Download size={13} />Download
                              </a>
                            ) : (
                              <span className="text-slate-400">{doc.download_restricted_reason ?? 'Restricted'}</span>
                            )}
                          </div>
                        )) : <p className="text-sm text-gray-400">No verification documents listed.</p>}
                      </div>
                    </div>

                    <div>
                      <b className="text-sm text-slate-800">Company Interview History</b>
                      <div className="mt-2 space-y-2">
                        {profile.interview_history?.length ? profile.interview_history.map(item => (
                          <div key={item.id} className="rounded-xl bg-slate-50 p-3 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <b>{item.job?.title ?? 'General interview'} · {item.request_type}</b>
                              <span className={`rounded-full border px-2 py-0.5 capitalize ${statusBadgeTone(item.status)}`}>{formatLabel(item.status)}</span>
                            </div>
                            <p className="mt-1 text-slate-500">
                              Requested {new Date(item.created_at).toLocaleString('en-IN')}
                              {item.scheduled_at ? ` · Scheduled ${new Date(item.scheduled_at).toLocaleString('en-IN')}` : ''}
                            </p>
                            {item.outcome && <p className="mt-1 font-medium text-slate-700">Outcome: {formatLabel(item.outcome)}{item.feedback ? ` — ${item.feedback}` : ''}</p>}
                            {!!item.audit_events?.length && (
                              <details className="mt-2">
                                <summary className="cursor-pointer font-semibold text-blue-700">Audit trail ({item.audit_events.length})</summary>
                                <div className="mt-1 space-y-1 border-t border-slate-200 pt-1">
                                  {item.audit_events.map(audit => (
                                    <div key={audit.id} className="flex justify-between gap-2 text-[11px] text-slate-600">
                                      <span className="capitalize">{formatLabel(audit.action)} ({audit.old_status ? `${formatLabel(audit.old_status)} → ` : ''}{formatLabel(audit.new_status)})</span>
                                      <span className="text-slate-400">{new Date(audit.created_at).toLocaleString('en-IN')}</span>
                                    </div>
                                  ))}
                                </div>
                              </details>
                            )}
                          </div>
                        )) : <p className="text-sm text-gray-400">No interview requests with your company yet.</p>}
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-red-600">Unable to load Associate profile details.</p>
                )}

                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900">Contact & Interview Request{selectedJob ? ` · ${selectedJob.title}` : ' · General'}</h3>
                    {currentRequest && (
                      <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${statusBadgeTone(currentRequest.status)}`}>
                        {formatLabel(currentRequest.status)}
                      </span>
                    )}
                  </div>

                  {revealedContact ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-green-50 p-3 text-sm text-green-900">
                      <div>
                        <p className="text-xs font-semibold uppercase text-green-700">Authorized Phone Number</p>
                        <p className="font-mono text-base font-bold">{revealedContact.mobile}</p>
                      </div>
                      <a href={revealedContact.tel_url} className="inline-flex items-center gap-1.5 rounded-xl bg-green-700 px-4 py-2 text-xs font-bold text-white hover:bg-green-800">
                        <Phone size={14} /> Call {revealedContact.mobile}
                      </a>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">
                      {profile?.associate.can_reveal_contact
                        ? 'Contact reveal is authorized. Click Reveal Phone Number to log access and display the Associate number.'
                        : 'Submit an interview request or receive a company application to unlock phone reveal.'}
                    </p>
                  )}

                  {!activeRequest && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <label>
                        <span className="form-label">Interview Type</span>
                        <select className="form-input mt-1" value={requestType} onChange={event => setRequestType(event.target.value as InterviewRequestType)}>
                          {REQUEST_TYPES.map(type => <option key={type} value={type}>{type}</option>)}
                        </select>
                      </label>
                      <label>
                        <span className="form-label">Proposed date and time</span>
                        <input type="datetime-local" className="form-input mt-1" value={scheduledAt} onChange={event => setScheduledAt(event.target.value)} />
                      </label>
                      <label>
                        <span className="form-label">Preferred date (optional)</span>
                        <input type="date" className="form-input mt-1" value={preferredDate} onChange={event => setPreferredDate(event.target.value)} />
                      </label>
                      <label>
                        <span className="form-label">Preferred time (optional)</span>
                        <input className="form-input mt-1" placeholder="e.g. 11:00 AM" value={preferredTime} onChange={event => setPreferredTime(event.target.value)} />
                      </label>
                      <label className="sm:col-span-2">
                        <span className="form-label">Message</span>
                        <input className="form-input mt-1" placeholder={`Interview request from ${company.company_name}`} value={message} onChange={event => setMessage(event.target.value)} />
                      </label>
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" disabled={busy === 'contact'} onClick={() => void revealContact()} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50">
                      <Phone className="mr-1.5 inline" size={14} />{busy === 'contact' ? 'Revealing…' : revealedContact ? 'Refresh Phone' : 'Reveal Phone Number'}
                    </button>
                    {canCancelCurrentRequest ? (
                      <button type="button" disabled={!!busy} onClick={() => void cancelRequest()} className="rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white hover:bg-red-800 disabled:opacity-50">
                        {busy === 'cancel' ? 'Cancelling…' : 'Cancel Interview Request'}
                      </button>
                    ) : !activeRequest ? (
                      <button type="button" disabled={!!busy || (!scheduledAt && !preferredDate)} onClick={() => void requestInterview()} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50">
                        <CheckCircle className="mr-1.5 inline" size={14} />{busy === 'request' ? 'Sending…' : 'Request Interview'}
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function Filter({ label, value, onChange, options, includeAll = true }: { label: string; value: string; onChange: (value: string) => void; options: Array<{ value: string; label: string }>; includeAll?: boolean }) {
  return (
    <label>
      <span className="form-label">{label}</span>
      <select className="form-input mt-1" value={value} onChange={event => onChange(event.target.value)}>
        {includeAll && <option value="">All</option>}
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

function Info({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <p className="text-xs text-gray-400">{label}</p>
      <p className="text-sm font-semibold text-slate-900">{value || 'Not provided'}</p>
    </div>
  );
}
