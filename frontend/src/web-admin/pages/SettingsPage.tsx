import { useEffect, useState } from 'react';
import { MapPin, Shield, User } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { getAttendanceLocationSettings, updateAttendanceLocationSettings, type AttendanceLocationSettings } from '../../services/attendanceLocationSettingsService';
import { getErrorMessage } from '../../services/apiErrors';
import { PageHeader, Card } from './_adminUi';

function Toggle({ on, onChange }: { on: boolean; onChange: () => void }) {
  return <button type="button" onClick={onChange} className={`relative h-6 w-11 rounded-full transition-colors ${on ? 'bg-green-700' : 'bg-slate-300'}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} /></button>;
}

const inputClass = 'mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-blue-400';

export default function SettingsPage() {
  const { profile } = useAuth();
  const [settings, setSettings] = useState<AttendanceLocationSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { getAttendanceLocationSettings().then(setSettings).catch(error => setError(getErrorMessage(error, 'Could not load attendance location settings.'))).finally(() => setLoading(false)); }, []);
  const set = <K extends keyof AttendanceLocationSettings>(key: K, value: AttendanceLocationSettings[K]) => setSettings(current => current ? { ...current, [key]: value } : current);
  const save = async () => {
    if (!settings) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const updated = await updateAttendanceLocationSettings(settings);
      setSettings(updated);
      setNotice('Attendance location policy saved. New attempts will use the updated policy version.');
    } catch (cause) { setError(getErrorMessage(cause, 'Could not save attendance location settings.')); }
    finally { setSaving(false); }
  };

  return <div className="max-w-4xl p-6">
    <PageHeader title="Settings" subtitle="Admin profile and audited platform configuration" />
    <Card className="mb-5">
      <h2 className="mb-4 flex items-center gap-2 font-bold text-gray-900"><User size={16} className="text-red-800" /> Admin Profile</h2>
      <div className="grid gap-4 md:grid-cols-2"><div><div className="text-xs text-gray-400">Name</div><div className="mt-0.5 text-sm font-semibold">{profile?.full_name || 'Super Admin'}</div></div><div><div className="text-xs text-gray-400">Email</div><div className="mt-0.5 text-sm font-semibold">{profile?.email || '--'}</div></div></div>
    </Card>
    <Card>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><h2 className="flex items-center gap-2 font-bold text-gray-900"><MapPin size={17} className="text-blue-700" /> Attendance Location Settings</h2><p className="mt-1 text-xs text-gray-500">Server-authoritative GPS, geofence, compatibility and review policy.</p></div>{settings && <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">Policy v{settings.policy_version} · {settings.source ?? 'database'}</span>}</div>
      {loading && <p className="text-sm text-gray-500">Loading settings...</p>}
      {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {notice && <p className="mb-3 rounded-xl bg-green-50 px-3 py-2 text-sm text-green-700">{notice}</p>}
      {settings && <div className="space-y-5">
        <div className="grid gap-3 md:grid-cols-2">{([
          ['accuracy_validation_enabled', 'Validate GPS accuracy'], ['precise_location_required', 'Require precise Android location'], ['site_verification_required', 'Require verified site coordinates'], ['exception_workflow_enabled', 'Allow attendance review requests'],
        ] as const).map(([key, label]) => <div key={key} className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-3"><span className="text-sm text-slate-700">{label}</span><Toggle on={settings[key]} onChange={() => set(key, !settings[key])} /></div>)}</div>
        <div className="grid gap-3 md:grid-cols-3">{([
          ['max_accepted_accuracy_meters', 'Maximum accepted accuracy (m)', 5, 500], ['poor_accuracy_threshold_meters', 'Poor accuracy threshold (m)', 10, 2000], ['acquisition_timeout_seconds', 'GPS timeout (seconds)', 5, 120], ['max_location_age_seconds', 'Maximum location age (seconds)', 5, 300], ['geofence_radius_meters', 'Attendance radius (m)', 25, 5000],
        ] as const).map(([key, label, min, max]) => <label key={key} className="text-xs font-semibold text-slate-600">{label}<input className={inputClass} type="number" min={min} max={max} value={settings[key]} onChange={event => set(key, Number(event.target.value))} /></label>)}</div>
        <div className="grid gap-3 md:grid-cols-3">
          <label className="text-xs font-semibold text-slate-600">Boundary uncertainty<select className={inputClass} value={settings.boundary_uncertainty_policy} onChange={event => set('boundary_uncertainty_policy', event.target.value as AttendanceLocationSettings['boundary_uncertainty_policy'])}><option value="review">Request review</option><option value="reject">Reject</option><option value="accept">Accept</option></select></label>
          <label className="text-xs font-semibold text-slate-600">Mock-location policy<select className={inputClass} value={settings.mock_location_policy} onChange={event => set('mock_location_policy', event.target.value as AttendanceLocationSettings['mock_location_policy'])}><option value="review">Request review</option><option value="block">Block</option><option value="audit">Audit only</option></select></label>
          <label className="text-xs font-semibold text-slate-600">Legacy application policy<select className={inputClass} value={settings.legacy_compatibility_policy} onChange={event => set('legacy_compatibility_policy', event.target.value as AttendanceLocationSettings['legacy_compatibility_policy'])}><option value="monitor">Accept and monitor</option><option value="accept">Accept</option><option value="block">Block</option></select></label>
        </div>
        <label className="block max-w-xs text-xs font-semibold text-slate-600">Minimum supported app version (optional)<input className={inputClass} value={settings.minimum_supported_app_version ?? ''} onChange={event => set('minimum_supported_app_version', event.target.value || null)} placeholder="e.g. 1.0.5" /></label>
        <div className="rounded-xl bg-amber-50 px-3 py-3 text-xs text-amber-800"><Shield size={14} className="mr-1 inline" />Keep compatibility mode during rollout. Enable strict enforcement only after migration, matching backend/frontend, the updated Android app and field testing.</div>
        <button type="button" disabled={saving} onClick={() => void save()} className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{saving ? 'Saving...' : 'Save attendance location policy'}</button>
      </div>}
    </Card>
  </div>;
}
