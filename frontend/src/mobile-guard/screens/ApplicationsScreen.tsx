import ReleaseAttachments from '../../components/ReleaseAttachments';
import { useHiringRefresh } from '../../hooks/useHiringRefresh';
// ApplicationsScreen — guard's job applications backed by the API
import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Briefcase, MapPin, Clock, CheckCircle, XCircle, Loader, AlertCircle, X, Map as MapIcon, ChevronRight } from 'lucide-react';
import { listMyApplications, listMyJobOffers, updateMyJobOffer, requestJobLeave } from '../../services/applicationService';
import JobRadiusMap from '../../components/map/JobRadiusMap';
import { listMyInterviewRequests, respondToInterviewRequest } from '../../services/hiringService';

const STATUS_CONFIG: Record<string, { icon: JSX.Element; color: string; bg: string; label: string }> = {
  applied: { icon: <Loader size={14} />, color: '#854d0e', bg: '#fef9c3', label: 'Applied' },
  viewed: { icon: <Loader size={14} />, color: '#075985', bg: '#e0f2fe', label: 'Viewed' },
  shortlisted: { icon: <CheckCircle size={14} />, color: '#1d4ed8', bg: '#dbeafe', label: 'Shortlisted' },
  selected: { icon: <CheckCircle size={14} />, color: '#166534', bg: '#dcfce7', label: 'Selected' },
  scheduled: { icon: <Loader size={14} />, color: '#075985', bg: '#e0f2fe', label: 'Interview Scheduled' },
  hired: { icon: <CheckCircle size={14} />, color: '#166534', bg: '#dcfce7', label: 'Hired' },
  leave_requested: { icon: <Loader size={14} />, color: '#854d0e', bg: '#fef9c3', label: 'Leave Requested' },
  completed: { icon: <CheckCircle size={14} />, color: '#475569', bg: '#f1f5f9', label: 'Completed' },
  released: { icon: <XCircle size={14} />, color: '#7c2d12', bg: '#fee2e2', label: 'Released' },
  not_hired: { icon: <XCircle size={14} />, color: '#7c2d12', bg: '#fee2e2', label: 'Not Hired' },
  offer_sent: { icon: <CheckCircle size={14} />, color: '#166534', bg: '#dcfce7', label: 'Awaiting Your Decision' },
  accepted: { icon: <CheckCircle size={14} />, color: '#166534', bg: '#dcfce7', label: 'Accepted' },
  joined: { icon: <CheckCircle size={14} />, color: '#166534', bg: '#dcfce7', label: 'Joined' },
  declined: { icon: <XCircle size={14} />, color: '#7c2d12', bg: '#fee2e2', label: 'Declined' },
  cancelled: { icon: <XCircle size={14} />, color: '#7c2d12', bg: '#fee2e2', label: 'Cancelled' },
  rejected: { icon: <XCircle size={14} />, color: '#7c2d12', bg: '#fee2e2', label: 'Rejected' },
};

const FALLBACK_STATUS = { icon: <Loader size={14} />, color: '#64748b', bg: '#f1f5f9', label: 'Pending' };

export default function ApplicationsScreen() {
  const [apps, setApps] = useState<any[]>([]);
  const [offers, setOffers] = useState<any[]>([]);
  const [interviews, setInterviews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedApp, setSelectedApp] = useState<any | null>(null);
  const [showMap, setShowMap] = useState(false);
  const [leaveApp, setLeaveApp] = useState<any | null>(null);
  const [leaveReason, setLeaveReason] = useState('');
  const [savingLeave, setSavingLeave] = useState(false);
  const [respondingOffer, setRespondingOffer] = useState<string | null>(null);
  const [respondingInterview, setRespondingInterview] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([listMyApplications(), listMyJobOffers(), listMyInterviewRequests()])
      .then(([applications, jobOffers, interviewRows]) => {
        setApps(applications ?? []);
        setOffers(jobOffers ?? []);
        setInterviews(interviewRows ?? []);
      })
      .catch(e => setError(e?.response?.data?.message || e.message))
      .finally(() => setLoading(false));
  }, []);

  const refresh = async () => {
    const [applications, jobOffers, interviewRows] = await Promise.all([listMyApplications(), listMyJobOffers(), listMyInterviewRequests()]);
    setApps(applications ?? []);
    setOffers(jobOffers ?? []);
    setInterviews(interviewRows ?? []);
  };

  useHiringRefresh(refresh);

  const respondToOffer = async (offerId: string, status: 'accepted' | 'declined') => {
    if (respondingOffer) return;
    setRespondingOffer(offerId);
    setSuccess(null);
    setError(null);
    try {
      await updateMyJobOffer(offerId, status);
      await refresh();
      setSuccess(status === 'accepted' ? 'Hiring confirmed. Your hired job and attendance location are now updated.' : 'Hiring proposal declined. You have not been hired for this job.');
    } catch (e: any) {
      setError(e?.response?.data?.message || e.message);
    }
    finally { setRespondingOffer(null); }
  };

  const respondToInterview = async (id: string, status: 'accepted' | 'rejected') => {
    if (respondingInterview) return;
    setRespondingInterview(id);
    setError(null);
    setSuccess(null);
    try { await respondToInterviewRequest(id, status); await refresh(); setSuccess(`Interview request ${status}.`); }
    catch (cause: any) { setError(cause?.response?.data?.message || cause.message); }
    finally { setRespondingInterview(null); }
  };

  const submitLeaveRequest = async () => {
    if (!leaveApp || !leaveReason.trim()) return;
    setError(null);
    setSavingLeave(true);
    try {
      await requestJobLeave(leaveApp.id, leaveReason.trim());
      setLeaveApp(null);
      setLeaveReason('');
      await refresh();
    } catch (e: any) {
      setError(e?.response?.data?.message || e.message);
    } finally {
      setSavingLeave(false);
    }
  };

  const closeDetails = () => {
    setSelectedApp(null);
    setShowMap(false);
  };

  const selectedJob = selectedApp?.job ?? null;
  const selectedSkills: string[] = Array.isArray(selectedJob?.required_skills)
    ? selectedJob.required_skills.filter(Boolean)
    : [];
  const selectedMapJobs = selectedJob ? [{
    id: selectedJob.id,
    title: selectedJob.title,
    company: selectedJob.company?.company_name ?? '',
    location: selectedJob.site?.site_name ?? '',
    latitude: selectedJob.site?.latitude ?? null,
    longitude: selectedJob.site?.longitude ?? null,
    address: selectedJob.site?.address ?? null,
    city: selectedJob.site?.city ?? null,
    state: selectedJob.site?.state ?? null,
    pincode: selectedJob.site?.pincode ?? null,
  }] : [];
  const selectedStatus = STATUS_CONFIG[String(selectedApp?.status ?? '').toLowerCase()] ?? FALLBACK_STATUS;
  const selectedLanguages: string[] = Array.isArray(selectedJob?.language_requirements)
    ? selectedJob.language_requirements.filter(Boolean)
    : [];

  return (
    <div className="pb-6">
      {/* Header */}
      <div
        className="px-4 pt-5 pb-5"
        style={{
          background: 'linear-gradient(135deg, #0f1e3c, #1a2d50)',
          paddingTop: 'max(20px, env(safe-area-inset-top, 20px))',
        }}
      >
        <h1 className="text-white font-bold text-xl">My Applications</h1>
        <p className="text-blue-200 text-xs mt-1">
          {loading ? 'Loading…' : `${apps.length} application${apps.length !== 1 ? 's' : ''} submitted`}
        </p>
      </div>

      {error && (
        <div className="mx-4 mt-3 flex items-center gap-2 px-3 py-2 rounded-xl bg-red-50 text-red-600 text-xs">
          <AlertCircle size={13} className="flex-shrink-0" />{error}
        </div>
      )}

      {success && <div role="status" className="mx-4 mt-3 rounded-xl bg-green-50 p-3 text-sm text-green-800">{success}</div>}

      <div className="px-4 mt-4 space-y-2.5">
        {!loading && interviews.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-bold text-slate-700">Interview Requests</h2>
              <span className="text-[11px] text-slate-400">{interviews.length}</span>
            </div>
            {interviews.map(interview => {
              const status = String(interview.status === 'requested' ? 'pending' : interview.status);
              return (
                <div key={interview.id} className="rounded-2xl bg-white p-4 shadow-sm">
                  <div className="flex justify-between gap-3">
                    <div>
                      <b className="text-sm">{interview.job?.title ?? 'General interview'}</b>
                      <p className="text-xs text-gray-500">
                        {interview.job?.company?.company_name ?? 'Employer'}
                        {interview.job?.site?.site_name ? ` · ${interview.job.site.site_name}` : ''}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {interview.request_type} · Requested {new Date(interview.created_at).toLocaleDateString('en-IN')}
                      </p>
                    </div>
                    <span className="h-fit rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold capitalize text-blue-700">{status}</span>
                  </div>
                  {interview.scheduled_at && (
                    <p className="mt-2 text-xs font-semibold text-slate-700">
                      Scheduled: {new Date(interview.scheduled_at).toLocaleString('en-IN')}
                    </p>
                  )}
                  {!interview.scheduled_at && (interview.preferred_date || interview.preferred_time) && (
                    <p className="mt-2 text-xs font-semibold text-slate-700">
                      Preferred: {interview.preferred_date ? new Date(interview.preferred_date).toLocaleDateString('en-IN') : ''} {interview.preferred_time ?? ''}
                    </p>
                  )}
                  {interview.message && <p className="mt-2 whitespace-pre-line text-xs text-gray-500">{interview.message}</p>}
                  {interview.outcome && (
                    <p className="mt-2 text-xs font-semibold text-slate-700">
                      Outcome: {String(interview.outcome).split('_').join(' ')}{interview.feedback ? ` — ${interview.feedback}` : ''}
                    </p>
                  )}
                  {!!interview.audit_events?.length && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-[11px] font-semibold text-blue-700">History ({interview.audit_events.length})</summary>
                      <div className="mt-1 space-y-1 border-t border-slate-100 pt-1">
                        {interview.audit_events.map(audit => (
                          <div key={audit.id} className="flex justify-between gap-2 text-[11px] text-slate-500">
                            <span className="capitalize">{String(audit.action).split('_').join(' ')}</span>
                            <span>{new Date(audit.created_at).toLocaleString('en-IN')}</span>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                  {status === 'pending' && (
                    <div className="mt-3 flex gap-2">
                      <button disabled={respondingInterview !== null} onClick={() => void respondToInterview(interview.id, 'accepted')} className="flex-1 rounded-xl bg-green-50 py-2 text-xs font-bold text-green-700 disabled:opacity-50">
                        {respondingInterview === interview.id ? 'Submitting…' : 'Accept'}
                      </button>
                      <button disabled={respondingInterview !== null} onClick={() => void respondToInterview(interview.id, 'rejected')} className="flex-1 rounded-xl bg-red-50 py-2 text-xs font-bold text-red-700 disabled:opacity-50">
                        {respondingInterview === interview.id ? 'Submitting…' : 'Reject'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {!loading && offers.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-sm font-bold text-slate-700">Hiring Proposals</h2>
              <span className="text-[11px] text-slate-400">{offers.length} offer{offers.length !== 1 ? 's' : ''}</span>
            </div>
            {[...offers].sort((a, b) => Number(b.status === 'sent') - Number(a.status === 'sent')).map((offer, i) => {
              const job = offer.job ?? {};
              const company = job.company?.company_name ?? '—';
              const status = String(offer.status ?? '').toLowerCase();
              const accepted = status === 'accepted';
              const declined = status === 'declined';
              return (
                <motion.div
                  key={offer.id}
                  className="rounded-2xl p-4"
                  style={{ background: 'white', boxShadow: '0 2px 12px rgba(0,0,0,0.07)' }}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.06 }}
                >
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="min-w-0">
                      <p className="font-bold text-gray-900 truncate">{job.title ?? 'Job offer'}</p>
                      <p className="text-xs text-gray-500 mt-0.5 truncate">{company}</p>
                    </div>
                    <span
                      className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full flex-shrink-0"
                      style={{ background: accepted ? '#dcfce7' : declined ? '#fee2e2' : '#fef9c3', color: accepted ? '#166534' : declined ? '#7c2d12' : '#854d0e' }}
                    >
                      {accepted ? <CheckCircle size={14} /> : declined ? <XCircle size={14} /> : <Loader size={14} />}
                      {accepted ? 'Hiring Accepted' : declined ? 'Declined' : status === 'sent' ? 'Awaiting Your Decision' : status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="flex gap-3 text-xs text-gray-400 flex-wrap">
                    {job.site?.site_name && <span className="flex items-center gap-1"><MapPin size={10} />{job.site.site_name}</span>}
                    {job.shift_type && <span className="flex items-center gap-1"><Clock size={10} />{job.shift_type} Shift</span>}
                    {job.salary_amount && (
                      <span className="font-bold" style={{ color: '#166534' }}>
                        {job.salary_amount} 🪙/{job.payment_type === 'Monthly' ? 'mo' : 'day'}
                      </span>
                    )}
                  </div>
                  {offer.terms_summary && <p className="mt-3 text-xs text-gray-500 leading-relaxed">{offer.terms_summary}</p>}
                  {status === 'sent' && <p className="mt-3 text-sm font-semibold text-slate-800">{company} has requested to hire you. Do you accept this hiring proposal?</p>}
                  <div className="mt-3 flex items-center gap-2">
                    {status === 'sent' ? (
                      <>
                        <button
                          disabled={respondingOffer !== null}
                           onClick={() => respondToOffer(offer.id, 'accepted')}
                          className="flex-1 py-2 rounded-xl bg-green-50 text-green-700 text-xs font-semibold"
                        >
                          {respondingOffer === offer.id ? 'Submitting…' : 'Yes, accept hiring'}
                        </button>
                        <button
                          disabled={respondingOffer !== null}
                           onClick={() => respondToOffer(offer.id, 'declined')}
                          className="flex-1 py-2 rounded-xl bg-red-50 text-red-700 text-xs font-semibold"
                        >
                          No, decline
                        </button>
                      </>
                    ) : (
                      <div className="flex-1 py-2 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold text-center">
                        {accepted ? 'Hiring confirmed. Your agreement is available after acceptance.' : declined ? 'Hiring proposal declined.' : 'This proposal is no longer pending.'}
                      </div>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        {loading ? (
          <div className="text-center py-16">
            <motion.div className="w-8 h-8 rounded-full border-2 border-blue-200 border-t-blue-600 mx-auto" animate={{ rotate: 360 }} transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }} />
            <p className="text-gray-400 text-sm mt-3">Loading applications…</p>
          </div>
        ) : apps.length === 0 ? (
          <motion.div
            className="text-center py-16"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            <Briefcase size={48} className="mx-auto mb-3 text-gray-200" />
            <p className="text-gray-400 font-medium">No applications yet</p>
            <p className="text-gray-300 text-sm mt-1">Browse jobs and apply to get started</p>
          </motion.div>
        ) : (
          apps.map((app, i) => {
            const job = app.job ?? {};
            const company = job.company?.company_name ?? '—';
            const city = job.site?.city ?? job.site?.site_name ?? '—';
            const statusCfg = STATUS_CONFIG[String(app.status ?? '').toLowerCase()] ?? FALLBACK_STATUS;
            return (
              <motion.div
                key={app.id}
                className="rounded-2xl p-4 cursor-pointer mobile-touch-interactive"
                style={{ background: 'white', boxShadow: '0 2px 12px rgba(0,0,0,0.07)' }}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.06 }}
                onClick={() => { setSelectedApp(app); setShowMap(false); }}
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="flex-1 min-w-0 mr-2">
                    <p className="font-bold text-gray-900 truncate">{job.title ?? 'Job removed'}</p>
                    <p className="text-xs text-gray-500 mt-0.5 truncate">{company}</p>
                  </div>
                  <span
                    className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full flex-shrink-0"
                    style={{ background: statusCfg.bg, color: statusCfg.color }}
                  >
                    {statusCfg.icon}
                    {statusCfg.label}
                  </span>
                </div>
                <div className="flex gap-3 text-xs text-gray-400 flex-wrap">
                  <span className="flex items-center gap-1"><MapPin size={10} />{city}</span>
                  {job.shift_type && <span className="flex items-center gap-1"><Clock size={10} />{job.shift_type} Shift</span>}
                  {job.salary_amount && (
                    <span className="font-bold" style={{ color: '#166534' }}>
                      {job.salary_amount} 🪙/{job.payment_type === 'Monthly' ? 'mo' : 'day'}
                    </span>
                  )}
                </div>
                <div className="mt-3 pt-3 border-t border-gray-50 text-xs text-gray-400">
                  Applied: {app.applied_at ? new Date(app.applied_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                  {app.notes && <span className="ml-2 text-gray-500">· {app.notes}</span>}
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    onClick={event => { event.stopPropagation(); setSelectedApp(app); setShowMap(true); }}
                    className="flex-1 py-2 rounded-xl bg-blue-50 text-blue-700 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <MapIcon size={13} /> View on Map
                  </button>
                  <button
                    onClick={event => { event.stopPropagation(); setSelectedApp(app); setShowMap(false); }}
                    className="flex-1 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1"
                  >
                    View Details <ChevronRight size={13} />
                  </button>
                </div>
                {String(app.status ?? '').toLowerCase() === 'hired' && (
                  <button
                    onClick={event => { event.stopPropagation(); setLeaveApp(app); setLeaveReason(''); }}
                    className="mt-2 w-full py-2 rounded-xl bg-red-50 text-red-700 text-xs font-semibold"
                  >
                    Request to Leave Job
                  </button>
                )}
              </motion.div>
            );
          })
        )}
      </div>

      <AnimatePresence>
        {selectedApp && selectedJob && (
          <motion.div
            className="fixed inset-0 z-[80] flex items-end"
            style={{ background: 'rgba(0,0,0,0.4)' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeDetails}
          >
            <motion.div
              className="w-full rounded-t-3xl overflow-hidden flex flex-col bg-white"
              style={{ maxHeight: '88dvh', paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 12px)' }}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 300, damping: 30 }}
              onClick={event => event.stopPropagation()}
            >
              <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
                <div className="w-10 h-1 rounded-full bg-gray-200" />
              </div>
              <div className="px-5 pb-4 overflow-y-auto mobile-scroll flex-1 min-h-0">
                <div className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <h2 className="text-xl font-bold text-gray-900">{selectedJob.title}</h2>
                    <p className="text-sm text-gray-500 mt-0.5">{selectedJob.company?.company_name ?? '—'}</p>
                  </div>
                  <button onClick={closeDetails} className="w-9 h-9 rounded-full bg-gray-100 text-gray-500 flex items-center justify-center flex-shrink-0" aria-label="Close application details">
                    <X size={16} />
                  </button>
                </div>

                <div className="mb-4 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full" style={{ background: selectedStatus.bg, color: selectedStatus.color }}>
                    {selectedStatus.icon}{selectedStatus.label}
                  </span>
                  <span className="text-xs text-gray-400">
                    Applied {selectedApp.applied_at ? new Date(selectedApp.applied_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                  </span>
                </div>

                {selectedApp.release_attachments?.length > 0 && <div className="mb-4 rounded-xl bg-blue-50 p-3"><h3 className="mb-2 text-sm font-bold">Release / termination documents</h3>{selectedApp.notes && <p className="mb-2 text-sm text-gray-600">{selectedApp.notes}</p>}<ReleaseAttachments application={selectedApp} role="associate" /></div>}
                <div className="grid grid-cols-2 gap-2.5 mb-4">
                  {[
                    { label: 'Salary', value: selectedJob.salary_amount ? `${selectedJob.salary_amount} 🪙/${selectedJob.payment_type === 'Monthly' ? 'mo' : 'day'}` : '—' },
                    { label: 'Shift', value: selectedJob.shift_type ?? '—' },
                    { label: 'Shift Hours', value: selectedJob.duty_hours ?? '—' },
                    { label: 'Openings', value: selectedJob.guards_required ? `${selectedJob.guards_required} posts` : '—' },
                    { label: 'Experience', value: selectedJob.experience_required ?? '—' },
                    { label: 'Qualification', value: selectedJob.qualification_required ?? '—' },
                    { label: 'Location', value: selectedJob.site?.site_name ?? selectedJob.site?.city ?? '—' },
                  ].map(item => (
                    <div key={item.label} className="rounded-xl p-3 bg-slate-50">
                      <div className="text-xs text-gray-400 mb-0.5">{item.label}</div>
                      <div className="text-sm font-bold text-slate-800 break-words">{item.value}</div>
                    </div>
                  ))}
                </div>

                <button
                  onClick={() => setShowMap(current => !current)}
                  className="w-full py-3 rounded-xl bg-blue-900 text-white text-sm font-bold flex items-center justify-center gap-2 mb-4"
                >
                  <MapIcon size={15} /> {showMap ? 'Hide Map' : 'View on Map'}
                </button>

                {showMap && (
                  <div className="mb-4">
                    <JobRadiusMap
                      jobs={selectedMapJobs}
                      radiusKm={100}
                      selectedJobId={selectedJob.id}
                      mapHeight={240}
                    />
                  </div>
                )}

                {selectedJob.description && (
                  <section className="mb-4">
                    <h3 className="text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wide">Description</h3>
                    <p className="text-sm text-gray-600 leading-relaxed">{selectedJob.description}</p>
                  </section>
                )}
                {selectedSkills.length > 0 && (
                  <section className="mb-4">
                    <h3 className="text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wide">Required Skills</h3>
                    <div className="flex flex-wrap gap-2">
                      {selectedSkills.map(skill => <span key={skill} className="text-xs px-3 py-1.5 rounded-full bg-blue-50 text-blue-700 font-medium">{skill}</span>)}
                    </div>
                  </section>
                )}
                {selectedLanguages.length > 0 && (
                  <section className="mb-4">
                    <h3 className="text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wide">Languages</h3>
                    <p className="text-sm text-gray-600">{selectedLanguages.join(', ')}</p>
                  </section>
                )}
                {selectedJob.special_instructions && (
                  <section className="mb-4">
                    <h3 className="text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wide">Special Instructions</h3>
                    <p className="text-sm text-gray-600 leading-relaxed">{selectedJob.special_instructions}</p>
                  </section>
                )}
                <section className="mb-2">
                  <h3 className="text-xs font-semibold text-gray-400 mb-2 uppercase tracking-wide">Facilities & Requirements</h3>
                  <div className="flex flex-wrap gap-2">
                    {selectedJob.uniform_required && <span className="text-xs px-3 py-1.5 rounded-full bg-slate-100 text-slate-700">Uniform required</span>}
                    {selectedJob.food_facility && <span className="text-xs px-3 py-1.5 rounded-full bg-green-50 text-green-700">Food facility</span>}
                    {selectedJob.accommodation_facility && <span className="text-xs px-3 py-1.5 rounded-full bg-green-50 text-green-700">Accommodation</span>}
                    {selectedJob.police_verification_required && <span className="text-xs px-3 py-1.5 rounded-full bg-amber-50 text-amber-700">Police verification required</span>}
                  </div>
                </section>
              </div>
            </motion.div>
          </motion.div>
        )}
        {leaveApp && (
          <motion.div
            className="fixed inset-0 z-[90] grid place-items-center p-4"
            style={{ background: 'rgba(0,0,0,0.4)' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !savingLeave && setLeaveApp(null)}
          >
            <motion.div
              className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              onClick={event => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-gray-900">Request to leave</h3>
                  <p className="mt-1 text-xs text-gray-500">{leaveApp.job?.title ?? 'Current job'}</p>
                </div>
                <button onClick={() => setLeaveApp(null)} className="grid h-8 w-8 place-items-center rounded-full bg-gray-100 text-gray-500"><X size={16} /></button>
              </div>
              <textarea
                value={leaveReason}
                onChange={event => setLeaveReason(event.target.value)}
                rows={4}
                placeholder="Enter reason"
                className="mt-4 w-full rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-red-300"
              />
              <div className="mt-4 flex gap-2">
                <button onClick={() => setLeaveApp(null)} className="flex-1 rounded-xl border border-gray-200 py-2 text-sm font-semibold text-gray-600">Cancel</button>
                <button onClick={() => void submitLeaveRequest()} disabled={savingLeave || !leaveReason.trim()} className="flex-1 rounded-xl bg-red-700 py-2 text-sm font-bold text-white disabled:opacity-50">
                  {savingLeave ? 'Submitting...' : 'Submit'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
