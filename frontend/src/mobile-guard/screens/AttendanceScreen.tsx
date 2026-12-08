import { useHiringRefresh } from '../../hooks/useHiringRefresh';
// AttendanceScreen — guard check-in/check-out backed by the API
import { useEffect, useState, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MapPin, Clock, CheckCircle, LogIn, LogOut, Calendar, AlertCircle, History, X, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  listMyAttendance,
  checkInAttendance,
  checkOutAttendance,
  requestAttendanceException,
  saveHistoricalAttendance,
  updateMyAttendance,
  getAttendanceConfiguration,
  type AttendanceLocationPolicy,
  type AttendanceLocationInput,
} from '../../services/attendanceService';
import { listMyApplications } from '../../services/applicationService';
import {
  acquireHighAccuracyPosition,
  requestNativeAppSettings,
  requestNativeLocationSettings,
  type LocationFailureReason,
  type LocationFix,
} from '../../lib/geoUtils';
import { resolveLocationName } from '../../services/geocodingService';
import { getErrorMessage } from '../../services/apiErrors';

type CapturedLocation = LocationFix & {
  locationName: string;
};

type LocationStage = 'idle' | 'checking_permissions' | 'acquiring' | 'improving' | 'verifying' | 'verified' | 'failed';

type AttendanceRequestPrompt = {
  type: 'in' | 'out';
  position: CapturedLocation | null;
  jobId?: string;
  attendanceRecordId?: string;
  reason: string;
};

function formatTime(value: string | null | undefined) {
  if (!value) return null;
  return new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}

function formatDate(date: Date) {
  return date.toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

function formatHours(total: number | string | null | undefined) {
  if (total == null) return null;
  const n = Number(total);
  if (Number.isNaN(n)) return null;
  return `${Math.floor(n)}h ${Math.round((n - Math.floor(n)) * 60)}m`;
}

function isToday(dateValue: string) {
  return new Date(dateValue).toDateString() === new Date().toDateString();
}

function localDateValue(date: Date) {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function timeInputValue(value: string | null | undefined) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toTimeString().slice(0, 5);
}

function yesterdayValue() {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  return localDateValue(date);
}

function coordinateLink(lat: number | string | null, lng: number | string | null) {
  if (lat == null || lng == null) return null;
  return `https://www.google.com/maps?q=${Number(lat)},${Number(lng)}`;
}

function coordinateLabel(lat: number, lng: number) {
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
}

function reverseLocationName(result: Awaited<ReturnType<typeof resolveLocationName>> | null, lat: number, lng: number) {
  const name = [result?.address, result?.city, result?.state, result?.pincode]
    .filter(Boolean)
    .join(', ')
    .trim();
  return name || `Device GPS ${coordinateLabel(lat, lng)}`;
}

function attendanceStatus(record: any) {
  if (record.status === 'rejected') return { label: 'Rejected', color: '#b91c1c', background: '#fee2e2' };
  if (['approved', 'verified'].includes(record.status)) return { label: 'Approved', color: '#166534', background: '#dcfce7' };
  return { label: 'Pending', color: '#854d0e', background: '#fef9c3' };
}

function isAttendancePending(record: any) {
  return !['approved', 'verified', 'rejected'].includes(record.status);
}

function EmployerDecision({ record }: { record: any }) {
  if (!['approved', 'verified', 'rejected'].includes(record.status) || !record.employer_remarks) return null;
  return (
    <p className="mt-2 text-xs whitespace-pre-wrap break-words" style={{ color: attendanceStatus(record).color }}>
      <span className="font-semibold">{record.status === 'rejected' ? 'Rejection reason: ' : 'Employer remarks: '}</span>
      {record.employer_remarks}
    </p>
  );
}

function attendanceDateKey(value: string) {
  return value.slice(0, 10);
}

const CURRENT_JOB_STATUSES = ['joined', 'hired', 'leave_requested'];
const CURRENT_JOB_STATUS_PRIORITY = new Map(CURRENT_JOB_STATUSES.map((status, index) => [status, index]));

function currentJobApplication(applications: any[]) {
  return applications
    .filter((app) => {
      const status = String(app.status ?? '').trim().toLowerCase();
      return Boolean(app.job_id ?? app.job?.id) && CURRENT_JOB_STATUS_PRIORITY.has(status);
    })
    .sort((a, b) => {
      const aStatus = String(a.status ?? '').trim().toLowerCase();
      const bStatus = String(b.status ?? '').trim().toLowerCase();
      const statusOrder = (CURRENT_JOB_STATUS_PRIORITY.get(aStatus) ?? 99) - (CURRENT_JOB_STATUS_PRIORITY.get(bStatus) ?? 99);
      if (statusOrder !== 0) return statusOrder;
      return new Date(b.updated_at ?? b.applied_at ?? 0).getTime() - new Date(a.updated_at ?? a.applied_at ?? 0).getTime();
    })[0] ?? null;
}

function jobAddress(job: any) {
  const site = job?.site;
  const company = job?.company;
  return site?.address || [site?.site_name, site?.city, site?.state, site?.pincode].filter(Boolean).join(', ')
    || company?.registered_address || company?.billing_address || [company?.city, company?.state, company?.pincode].filter(Boolean).join(', ')
    || 'Address not set';
}

function calendarCells(month: Date) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const mondayOffset = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  return [
    ...Array.from({ length: mondayOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => new Date(year, monthIndex, index + 1)),
  ];
}

export default function AttendanceScreen() {
  const now = new Date();

  const [records, setRecords] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flashError, setFlashError] = useState<string | null>(null);
  const [marking, setMarking] = useState(false);
  const [pulseActive, setPulseActive] = useState(false);
  const [successType, setSuccessType] = useState<'in' | 'out' | 'history' | null>(null);
  const [showHistoryForm, setShowHistoryForm] = useState(false);
  const [historySaving, setHistorySaving] = useState(false);
  const [historyDate, setHistoryDate] = useState(yesterdayValue);
  const [historyIn, setHistoryIn] = useState('09:00');
  const [historyOut, setHistoryOut] = useState('17:00');
  const [historyRemarks, setHistoryRemarks] = useState('');
  const [editingRecord, setEditingRecord] = useState<any | null>(null);
  const [editIn, setEditIn] = useState('');
  const [editOut, setEditOut] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(() => localDateValue(now));
  const [locationRequired, setLocationRequired] = useState<boolean | null>(null);
  const [locationPolicy, setLocationPolicy] = useState<AttendanceLocationPolicy | null>(null);
  const [locationStage, setLocationStage] = useState<LocationStage>('idle');
  const [locationAccuracy, setLocationAccuracy] = useState<number | null>(null);
  const [locationFailure, setLocationFailure] = useState<LocationFailureReason | null>(null);
  const [requestPrompt, setRequestPrompt] = useState<AttendanceRequestPrompt | null>(null);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [requestMessage, setRequestMessage] = useState('');
  const [requestSaving, setRequestSaving] = useState(false);

  const showError = (cause: unknown, fallback = 'Unable to complete this action.') => {
    const message = getErrorMessage(cause, fallback);
    setError(message);
    setFlashError(message);
  };

  const captureDeviceLocation = async (): Promise<CapturedLocation | null> => {
    if (!locationPolicy) throw new Error('Attendance location settings are still loading.');
    setLocationFailure(null);
    setLocationStage('checking_permissions');
    const result = await acquireHighAccuracyPosition({
      maxAccuracyMeters: locationPolicy.maxAcceptedAccuracyMeters,
      timeoutMs: locationPolicy.acquisitionTimeoutSeconds * 1000,
      maxAgeMs: locationPolicy.maxLocationAgeSeconds * 1000,
      onReading: reading => {
        setLocationAccuracy(reading.accuracyMeters);
        setLocationStage(reading.accuracyMeters != null && reading.accuracyMeters > locationPolicy.maxAcceptedAccuracyMeters ? 'improving' : 'acquiring');
      },
    });
    if (!result.position) {
      setLocationFailure(result.error);
      setLocationStage('failed');
      const message = result.error === 'precise_required'
        ? 'Precise Location is required. Enable it in device settings and retry.'
        : result.error === 'services_disabled'
          ? 'Location services are disabled. Turn on GPS and retry.'
          : result.error === 'permission_denied'
            ? 'Location permission was denied. Allow Precise Location and retry.'
            : result.error === 'timeout'
              ? 'GPS acquisition timed out. Move to an open area and retry.'
              : 'Unable to acquire the device location. Please retry.';
      const failure = new Error(message) as Error & { locationFailure?: LocationFailureReason };
      if (result.error) failure.locationFailure = result.error;
      throw failure;
    }
    const position = result.position;
    setLocationAccuracy(position.accuracyMeters);
    setLocationStage(position.accuracyMeters != null && position.accuracyMeters > locationPolicy.maxAcceptedAccuracyMeters ? 'improving' : 'verifying');
    const reverse = await resolveLocationName(position.lat, position.lng);
    return {
      ...position,
      locationName: reverseLocationName(reverse, position.lat, position.lng),
    };
  };

  useEffect(() => {
    void getAttendanceConfiguration()
      .then(config => { setLocationRequired(config.attendanceLocationEnabled); setLocationPolicy(config.policy); })
      .catch(() => setLocationRequired(true));
    listMyApplications().then(data => setApplications(data ?? [])).catch(() => {});
    const load = () => listMyAttendance()
      .then(setRecords)
      .catch(e => showError(e, 'Could not load attendance.'))
      .finally(() => setLoading(false));
    void load();
    const timer = window.setInterval(load, 60_000);
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') void load(); };
    window.addEventListener('focus', load);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', load);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, []);

  useEffect(() => {
    if (!flashError) return;
    const timer = window.setTimeout(() => setFlashError(null), 5000);
    return () => window.clearTimeout(timer);
  }, [flashError]);

  useHiringRefresh(async () => { setApplications((await listMyApplications()) ?? []); });

  const todayRecord = records.find(r => isToday(r.attendance_date));
  const canMarkIn = !loading && locationRequired !== null && Boolean(currentJobApplication(applications)) && !todayRecord;
  const canMarkOut = Boolean(locationRequired !== null && todayRecord && !todayRecord.out_time);

  const handleMark = async (type: 'in' | 'out') => {
    setPulseActive(true);
    setMarking(true);
    setError(null);
    setFlashError(null);
    let position: CapturedLocation | null = null;
    try {
      if (locationRequired === null) throw new Error('Attendance settings are still loading. Please try again.');
      position = await captureDeviceLocation();
      setLocationStage('verifying');
      const locationInput: AttendanceLocationInput = {
        latitude: position?.lat,
        longitude: position?.lng,
        locationName: position?.locationName,
        accuracyMeters: position?.accuracyMeters,
        acquiredAt: position?.acquiredAt,
        permissionPrecision: position?.permissionPrecision,
        mocked: position?.mocked,
        locationSource: position?.source,
        acquisitionDurationMs: position?.acquisitionDurationMs,
        locationContractVersion: position?.accuracyMeters != null && position?.acquiredAt ? 'v2' : null,
        appVersion: position?.appVersion,
      };
      if (type === 'in') {
        const record = await checkInAttendance({
          ...locationInput,
          jobId: currentJobId,
        });
        setRecords(prev => [record, ...prev]);
      } else if (todayRecord) {
        const record = await checkOutAttendance(todayRecord.id, {
          ...locationInput,
        });
        setRecords(prev => prev.map(r => (r.id === record.id ? record : r)));
      }
      setSuccessType(type);
      setLocationStage('verified');
      setTimeout(() => setSuccessType(null), 2000);
    } catch (e: any) {
      if (e?.locationFailure) setLocationFailure(e.locationFailure);
      setLocationStage('failed');
      showError(e, type === 'in' ? 'Could not check in.' : 'Could not check out.');
      const locationError = e?.response?.data?.attendance_location_error;
      if (locationError?.request_attendance_available) {
        setRequestPrompt({
          type,
          position: locationError.device_latitude != null && locationError.device_longitude != null
            ? {
                lat: Number(locationError.device_latitude),
                lng: Number(locationError.device_longitude),
                locationName: position?.locationName ?? `Device GPS ${coordinateLabel(Number(locationError.device_latitude), Number(locationError.device_longitude))}`,
                accuracyMeters: locationError.accuracy_meters == null ? null : Number(locationError.accuracy_meters),
                acquiredAt: locationError.acquired_at ?? new Date().toISOString(),
                permissionPrecision: locationError.permission_precision ?? 'unavailable',
                mocked: locationError.mocked ?? null,
                source: position?.source ?? 'browser_geolocation',
                acquisitionDurationMs: position?.acquisitionDurationMs ?? 0,
                appVersion: position?.appVersion ?? null,
              }
            : position,
          jobId: type === 'in' ? currentJobId : todayRecord?.job_id ?? todayRecord?.job_posts?.id,
          attendanceRecordId: type === 'out' ? todayRecord?.id : undefined,
          reason: locationError.reason ?? getErrorMessage(e),
        });
        setShowRequestModal(false);
        setRequestMessage('');
      }
    } finally {
      setMarking(false);
      setPulseActive(false);
    }
  };

  const submitAttendanceRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!requestPrompt) return;
    setRequestSaving(true);
    setError(null);
    setFlashError(null);
    try {
      await requestAttendanceException({
        requestType: requestPrompt.type === 'in' ? 'check_in' : 'check_out',
        message: requestMessage,
        jobId: requestPrompt.jobId,
        attendanceRecordId: requestPrompt.attendanceRecordId,
        latitude: requestPrompt.position?.lat,
        longitude: requestPrompt.position?.lng,
        locationName: requestPrompt.position?.locationName,
        accuracyMeters: requestPrompt.position?.accuracyMeters,
        acquiredAt: requestPrompt.position?.acquiredAt,
        permissionPrecision: requestPrompt.position?.permissionPrecision,
        mocked: requestPrompt.position?.mocked,
        locationSource: requestPrompt.position?.source,
        acquisitionDurationMs: requestPrompt.position?.acquisitionDurationMs,
        locationContractVersion: requestPrompt.position?.accuracyMeters != null ? 'v2' : null,
        appVersion: requestPrompt.position?.appVersion,
      });
      setRequestPrompt(null);
      setShowRequestModal(false);
      setRequestMessage('');
      setSuccessType('history');
      setTimeout(() => setSuccessType(null), 2000);
    } catch (e: any) {
      showError(e, 'Could not submit attendance request.');
    } finally {
      setRequestSaving(false);
    }
  };

  const openLocationSettings = async () => {
    const opened = locationFailure === 'services_disabled'
      ? await requestNativeLocationSettings()
      : await requestNativeAppSettings();
    if (!opened) setFlashError('Open your device settings, enable Precise Location for Granvia, then retry.');
  };

  const saveHistory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setHistorySaving(true);
    setError(null);
    setFlashError(null);
    try {
      const inTime = new Date(`${historyDate}T${historyIn}:00`);
      const outTime = new Date(`${historyDate}T${historyOut}:00`);
      if (outTime <= inTime) outTime.setDate(outTime.getDate() + 1);
      if (outTime > new Date()) throw new Error('Historical check-out cannot be in the future.');

      const record = await saveHistoricalAttendance({
        attendanceDate: historyDate,
        inTime: inTime.toISOString(),
        outTime: outTime.toISOString(),
        guardRemarks: historyRemarks || undefined,
      });
      setRecords(prev => [record, ...prev.filter(r => r.id !== record.id)]);
      setShowHistoryForm(false);
      setHistoryRemarks('');
      setSuccessType('history');
      setTimeout(() => setSuccessType(null), 2000);
    } catch (e: any) {
      showError(e, 'Could not submit past attendance.');
    } finally {
      setHistorySaving(false);
    }
  };

  const openEditRecord = (record: any) => {
    setError(null);
    setFlashError(null);
    setEditingRecord(record);
    setEditIn(timeInputValue(record.in_time));
    setEditOut(timeInputValue(record.out_time));
    setEditRemarks(record.guard_remarks ?? '');
  };

  const saveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingRecord) return;
    setEditSaving(true);
    setError(null);
    setFlashError(null);
    try {
      const dateKey = attendanceDateKey(editingRecord.attendance_date);
      const inTime = new Date(`${dateKey}T${editIn}:00`);
      const outTime = new Date(`${dateKey}T${editOut}:00`);
      if (outTime <= inTime) outTime.setDate(outTime.getDate() + 1);
      const updated = await updateMyAttendance(editingRecord.id, {
        inTime: inTime.toISOString(),
        outTime: outTime.toISOString(),
        guardRemarks: editRemarks || undefined,
      });
      setRecords(prev => prev.map(record => record.id === updated.id ? updated : record));
      setEditingRecord(null);
      setSuccessType('history');
      setTimeout(() => setSuccessType(null), 2000);
    } catch (e: any) {
      showError(e, 'Could not save attendance changes.');
    } finally {
      setEditSaving(false);
    }
  };

  const recentDays = records.slice(0, 7);
  const recordsByDate = records.reduce<Record<string, any[]>>((grouped, record) => {
    const key = attendanceDateKey(record.attendance_date);
    (grouped[key] ||= []).push(record);
    return grouped;
  }, {});
  const monthPrefix = `${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth() + 1).padStart(2, '0')}`;
  const monthRecords = records.filter(record => attendanceDateKey(record.attendance_date).startsWith(monthPrefix));
  const monthDays = new Set(monthRecords.map(record => attendanceDateKey(record.attendance_date))).size;
  const monthHours = monthRecords.reduce((sum, record) => sum + Number(record.total_hours ?? 0), 0);
  const monthPending = monthRecords.filter(isAttendancePending).length;
  const monthIncomplete = monthRecords.filter(record => !record.out_time).length;
  const selectedRecords = recordsByDate[selectedDate] ?? [];
  const isCurrentCalendarMonth = calendarMonth.getFullYear() === now.getFullYear() && calendarMonth.getMonth() === now.getMonth();
  const currentApp = currentJobApplication(applications);
  const currentJob = currentApp?.job;
  const currentJobId = currentApp?.job_id ?? currentJob?.id;

  const moveCalendarMonth = (amount: number) => {
    const target = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + amount, 1);
    const currentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    if (target > currentMonth) return;
    setCalendarMonth(target);
    setSelectedDate(target.getTime() === currentMonth.getTime() ? localDateValue(now) : localDateValue(target));
  };

  return (
    <div className="pb-4">
      <AnimatePresence>
        {flashError && (
          <motion.div
            className="fixed left-3 right-3 top-3 z-[120] flex items-start gap-2 rounded-2xl bg-red-600 px-4 py-3 text-sm font-semibold text-white shadow-2xl"
            style={{ paddingTop: 'max(12px, env(safe-area-inset-top, 12px))' }}
            initial={{ opacity: 0, y: -18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.98 }}
            role="alert"
          >
            <AlertCircle size={18} className="mt-0.5 flex-shrink-0" />
            <span className="min-w-0 flex-1 leading-snug">{flashError}</span>
            <button type="button" aria-label="Dismiss error" onClick={() => setFlashError(null)} className="rounded-full p-0.5 text-white/90">
              <X size={16} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Header */}
      <div
        className="px-4 pt-5 pb-6"
        style={{
          background: 'linear-gradient(135deg, #0f1e3c, #1a2d50)',
          paddingTop: 'max(20px, env(safe-area-inset-top, 20px))',
        }}
      >
        <h1 className="text-white font-bold text-xl mb-1">Attendance</h1>
        <p className="text-blue-200 text-xs">{formatDate(now)}</p>
        <div className="mt-4 rounded-2xl bg-white/10 p-3" style={{ border: '1px solid rgba(255,255,255,0.12)' }}>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-blue-200">Current job</p>
          <p className="mt-1 truncate text-sm font-bold text-white">{currentJob?.title ?? 'No active assignment'}</p>
          <p className="mt-0.5 truncate text-xs text-blue-100">{currentJob?.company?.company_name ?? 'Company not set'}</p>
          <p className="mt-0.5 text-[11px] leading-snug text-blue-200">{currentJob ? jobAddress(currentJob) : 'Assigned job details will appear here.'}</p>
        </div>
      </div>

      {/* Errors */}
      {error && (
        <div className="mx-4 mt-3 flex items-center gap-2 px-3 py-2 rounded-xl bg-red-50 text-red-600 text-xs">
          <AlertCircle size={13} className="flex-shrink-0" />{error}
        </div>
      )}
      {requestPrompt && (
        <div className="mx-4 mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-semibold text-amber-800">{requestPrompt.reason}</p>
          <button
            type="button"
            onClick={() => setShowRequestModal(true)}
            className="mt-2 w-full rounded-xl bg-amber-700 px-3 py-2.5 text-sm font-bold text-white"
          >
            Request Attendance
          </button>
        </div>
      )}

      {/* Main mark card */}
      <div className="px-4 mt-4">
        <motion.div
          className="rounded-3xl p-6 text-center relative overflow-hidden"
          style={{ background: 'white', boxShadow: '0 8px 32px rgba(0,0,0,0.1)' }}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
        >
          {/* GPS pulse animation */}
          <div className="relative flex justify-center mb-5">
            {pulseActive && [1, 2, 3].map(ring => (
              <motion.div
                key={ring}
                className="absolute rounded-full border border-blue-300"
                style={{ width: 50 + ring * 30, height: 50 + ring * 30 }}
                animate={{ scale: [1, 1.5], opacity: [0.5, 0] }}
                transition={{ duration: 1.5, repeat: Infinity, delay: ring * 0.4 }}
              />
            ))}
            <div
              className="w-14 h-14 rounded-full flex items-center justify-center"
              style={{ background: todayRecord?.out_time ? '#dcfce7' : todayRecord ? '#fef9c3' : '#f0f4f8' }}
            >
              <MapPin size={24} style={{ color: todayRecord?.out_time ? '#166534' : todayRecord ? '#854d0e' : '#64748b' }} />
            </div>
          </div>

          {/* Status */}
          <AnimatePresence mode="wait">
            {successType ? (
              <motion.div
                className="flex flex-col items-center gap-2"
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <CheckCircle size={40} style={{ color: '#22c55e' }} />
                <p className="font-bold text-lg text-gray-800">
                  {successType === 'in' ? 'Checked In!' : successType === 'out' ? 'Checked Out!' : 'Past Attendance Submitted!'}
                </p>
                <p className="text-sm text-gray-400">
                  {successType === 'history' ? 'Pending employer verification' : formatTime(now.toISOString())}
                </p>
              </motion.div>
            ) : (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <p className="text-sm font-semibold text-gray-500 mb-4">
                  {loading ? 'Loading…' : todayRecord && !isAttendancePending(todayRecord) ? attendanceStatus(todayRecord).label : todayRecord?.out_time ? 'Pending employer approval' : todayRecord ? 'Currently Active' : 'Not Checked In'}
                </p>

                {todayRecord && <EmployerDecision record={todayRecord} />}

                {/* In/Out times */}
                <div className="flex justify-around bg-gray-50 rounded-2xl p-4 mb-5">
                  <div className="text-center">
                    <div className="text-xs text-gray-400 mb-1">CHECK IN</div>
                    <div className="font-bold text-gray-800">{formatTime(todayRecord?.in_time) || '--:--'}</div>
                    <div className="w-6 h-1 rounded-full mt-1.5 mx-auto" style={{ background: todayRecord ? '#22c55e' : '#e2e8f0' }} />
                  </div>
                  <div className="w-px bg-gray-200" />
                  <div className="text-center">
                    <div className="text-xs text-gray-400 mb-1">CHECK OUT</div>
                    <div className="font-bold text-gray-800">{formatTime(todayRecord?.out_time) || '--:--'}</div>
                    <div className="w-6 h-1 rounded-full mt-1.5 mx-auto" style={{ background: todayRecord?.out_time ? '#ef4444' : '#e2e8f0' }} />
                  </div>
                  <div className="w-px bg-gray-200" />
                  <div className="text-center">
                    <div className="text-xs text-gray-400 mb-1">HOURS</div>
                    <div className="font-bold" style={{ color: '#0f1e3c' }}>{formatHours(todayRecord?.total_hours) || '--'}</div>
                  </div>
                </div>

                {locationStage !== 'idle' && locationStage !== 'verified' && (
                  <div className={`mb-4 rounded-xl px-3 py-2 text-left text-xs ${locationStage === 'failed' ? 'bg-amber-50 text-amber-800' : 'bg-blue-50 text-blue-800'}`}>
                    <p className="font-semibold">
                      {locationStage === 'checking_permissions' ? 'Checking location permissions...'
                        : locationStage === 'acquiring' ? 'Acquiring GPS location...'
                          : locationStage === 'improving' ? 'Improving GPS accuracy...'
                            : locationStage === 'verifying' ? 'Verifying assigned work site...'
                              : locationFailure === 'precise_required' ? 'Precise Location required'
                                : locationFailure === 'services_disabled' ? 'Location services disabled'
                                  : 'Unable to verify location'}
                    </p>
                    {locationAccuracy != null && <p className="mt-1">Current GPS accuracy: approximately {Math.round(locationAccuracy)} m</p>}
                    {locationStage === 'failed' && (
                      <div className="mt-2 flex gap-2">
                        <button type="button" disabled={marking} onClick={() => void handleMark(todayRecord && !todayRecord.out_time ? 'out' : 'in')} className="rounded-lg bg-amber-700 px-3 py-2 font-bold text-white disabled:opacity-60">Retry Location</button>
                        {['precise_required', 'permission_denied', 'services_disabled'].includes(locationFailure ?? '') && (
                          <button type="button" onClick={() => void openLocationSettings()} className="rounded-lg border border-amber-400 bg-white px-3 py-2 font-bold">Open Settings</button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Action buttons */}
                <div className="flex gap-3">
                  {canMarkIn && (
                    <motion.button
                      onClick={() => handleMark('in')}
                      disabled={marking}
                      className="flex-1 py-4 rounded-2xl font-bold text-white text-sm flex items-center justify-center gap-2 mobile-touch-interactive"
                      style={{ background: 'linear-gradient(135deg, #0f1e3c, #1a2d50)' }}
                      whileTap={{ scale: 0.97 }}
                    >
                      {marking ? (
                        <motion.div className="w-5 h-5 rounded-full border-2 border-white border-t-transparent" animate={{ rotate: 360 }} transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }} />
                      ) : (
                        <><LogIn size={16} /> Check In</>
                      )}
                    </motion.button>
                  )}
                  {canMarkOut && (
                    <motion.button
                      onClick={() => handleMark('out')}
                      disabled={marking}
                      className="flex-1 py-4 rounded-2xl font-bold text-white text-sm flex items-center justify-center gap-2 mobile-touch-interactive"
                      style={{ background: 'linear-gradient(135deg, #8b1a1a, #c0392b)' }}
                      whileTap={{ scale: 0.97 }}
                    >
                      {marking ? (
                        <motion.div className="w-5 h-5 rounded-full border-2 border-white border-t-transparent" animate={{ rotate: 360 }} transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }} />
                      ) : (
                        <><LogOut size={16} /> Check Out</>
                      )}
                    </motion.button>
                  )}
                  {todayRecord?.out_time && (
                    <div className="flex-1 py-4 rounded-2xl text-center text-sm font-bold" style={{ background: '#dcfce7', color: '#166534' }}>
                      Shift Complete
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      {/* Monthly attendance calendar */}
      <div className="px-4 mt-4">
        <div className="rounded-3xl bg-white p-4" style={{ boxShadow: '0 4px 18px rgba(0,0,0,0.07)' }}>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-gray-800">Attendance Summary</h2>
              <p className="text-[11px] text-gray-400">Tap a marked date to view details</p>
            </div>
            <div className="flex items-center gap-1">
              <button aria-label="Previous month" onClick={() => moveCalendarMonth(-1)} className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-slate-600 mobile-touch-interactive"><ChevronLeft size={16} /></button>
              <p className="w-28 text-center text-sm font-bold text-slate-800">{calendarMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</p>
              <button aria-label="Next month" disabled={isCurrentCalendarMonth} onClick={() => moveCalendarMonth(1)} className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-slate-600 disabled:opacity-30 mobile-touch-interactive"><ChevronRight size={16} /></button>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 mb-4">
            <div className="rounded-xl bg-blue-50 p-2 text-center"><p className="text-lg font-bold text-blue-900">{monthDays}</p><p className="text-[10px] text-blue-700">Days</p></div>
            <div className="rounded-xl bg-green-50 p-2 text-center"><p className="text-lg font-bold text-green-800">{Math.round(monthHours * 10) / 10}</p><p className="text-[10px] text-green-700">Hours</p></div>
            <div className="rounded-xl bg-amber-50 p-2 text-center"><p className="text-lg font-bold text-amber-800">{monthPending}</p><p className="text-[10px] text-amber-700">Pending</p></div>
            <div className="rounded-xl bg-red-50 p-2 text-center"><p className="text-lg font-bold text-red-700">{monthIncomplete}</p><p className="text-[10px] text-red-600">Incomplete</p></div>
          </div>

          <div className="grid grid-cols-7 mb-1">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <div key={day} className="py-1 text-center text-[10px] font-semibold text-gray-400">{day}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-y-1">
            {calendarCells(calendarMonth).map((date, index) => {
              if (!date) return <div key={`blank-${index}`} className="h-10" />;
              const key = localDateValue(date);
              const dayRecords = recordsByDate[key] ?? [];
              const hasIncomplete = dayRecords.some(record => !record.out_time);
              const hasRejected = dayRecords.some(record => record.status === 'rejected');
              const hasPending = dayRecords.some(isAttendancePending);
              const statusColor = hasRejected ? '#b91c1c' : hasIncomplete ? '#dc2626' : hasPending ? '#d97706' : dayRecords.length ? '#16a34a' : null;
              const selected = selectedDate === key;
              const today = key === localDateValue(now);
              return (
                <button
                  key={key}
                  onClick={() => setSelectedDate(key)}
                  className="h-10 rounded-xl flex flex-col items-center justify-center text-xs font-semibold mobile-touch-interactive"
                  style={{ background: selected ? '#0f1e3c' : today ? '#eff6ff' : 'transparent', color: selected ? 'white' : '#334155' }}
                >
                  <span>{date.getDate()}</span>
                  <span className="w-1.5 h-1.5 rounded-full mt-0.5" style={{ background: statusColor ?? 'transparent' }} />
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-center gap-3 mt-3 pt-3 border-t border-gray-100 text-[10px] text-gray-500">
            <span className="flex items-center gap-1"><i className="w-2 h-2 rounded-full bg-green-600" />Approved</span>
            <span className="flex items-center gap-1"><i className="w-2 h-2 rounded-full bg-amber-600" />Pending</span>
            <span className="flex items-center gap-1"><i className="w-2 h-2 rounded-full bg-red-600" />Rejected / Incomplete</span>
          </div>

          {selectedRecords.length > 0 && (
            <div className="mt-3 pt-3 border-t border-gray-100">
              <p className="text-xs font-bold text-gray-700 mb-2">{new Date(`${selectedDate}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
              <div className="space-y-2">
                {selectedRecords.map(record => {
                  const editable = !['approved', 'verified'].includes(record.status);
                  const status = attendanceStatus(record);
                  return (
                  <div key={record.id} className="rounded-xl bg-slate-50 px-3 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-gray-800 truncate">{record.job_posts?.title ?? 'Attendance'}</p>
                      {editable && <button onClick={() => openEditRecord(record)} className="mt-1 text-[10px] font-semibold text-blue-700">Edit attendance</button>}
                      <p className="text-[11px] text-gray-500">{formatTime(record.in_time) ?? '--'} – {formatTime(record.out_time) ?? 'Not checked out'}</p>
                      <EmployerDecision record={record} />
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-xs font-bold text-blue-900">{formatHours(record.total_hours) ?? '--'}</p>
                      <p className="text-[10px]" style={{ color: status.color }}>{status.label}</p>
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          )}
          {selectedRecords.length === 0 && selectedDate.startsWith(monthPrefix) && (
            <p className="mt-3 pt-3 border-t border-gray-100 text-center text-xs text-gray-400">No attendance recorded for this date.</p>
          )}
        </div>
      </div>

      {/* Past-date attendance correction */}
      <div className="px-4 mt-4">
        {!showHistoryForm ? (
          <button
            onClick={() => { setError(null); setFlashError(null); setShowHistoryForm(true); }}
            className="w-full py-3.5 rounded-2xl border border-blue-100 bg-blue-50 text-blue-800 text-sm font-semibold flex items-center justify-center gap-2 mobile-touch-interactive"
          >
            <History size={16} /> Add or correct past attendance
          </button>
        ) : (
          <form onSubmit={saveHistory} className="rounded-2xl bg-white p-4" style={{ boxShadow: '0 3px 14px rgba(0,0,0,0.07)' }}>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-bold text-gray-800">Past attendance</h3>
                <p className="text-xs text-gray-400">Submitted changes require employer verification.</p>
              </div>
              <button type="button" onClick={() => setShowHistoryForm(false)} className="p-2 rounded-lg bg-gray-50 text-gray-500"><X size={15} /></button>
            </div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Attendance date</label>
            <input
              type="date"
              value={historyDate}
              max={yesterdayValue()}
              onChange={e => setHistoryDate(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm mb-3"
            />
            <div className="grid grid-cols-2 gap-3 mb-3">
              <label className="text-xs font-semibold text-gray-600">
                Check-in time
                <input type="time" value={historyIn} onChange={e => setHistoryIn(e.target.value)} className="mt-1 w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm" />
              </label>
              <label className="text-xs font-semibold text-gray-600">
                Check-out time
                <input type="time" value={historyOut} onChange={e => setHistoryOut(e.target.value)} className="mt-1 w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm" />
              </label>
            </div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Reason / remarks</label>
            <textarea
              value={historyRemarks}
              onChange={e => setHistoryRemarks(e.target.value)}
              rows={2}
              placeholder="Why is this attendance being added or corrected?"
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm resize-none"
            />
            <p className="text-[11px] text-amber-700 bg-amber-50 rounded-lg px-2.5 py-2 mt-2">
              This is labelled as a historical manual entry and will remain pending until the connected employer verifies it.
            </p>
            {error && (
              <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-red-50 px-2.5 py-2 text-xs text-red-700">
                <AlertCircle size={14} className="mt-0.5 flex-shrink-0" /> {error}
              </p>
            )}
            <button
              type="submit"
              disabled={historySaving || !historyDate || !historyIn || !historyOut}
              className="w-full mt-3 py-3 rounded-xl bg-blue-900 text-white text-sm font-bold disabled:opacity-50"
            >
              {historySaving ? 'Submitting…' : 'Submit past attendance'}
            </button>
          </form>
        )}
      </div>

      {/* Attendance history */}
      <div className="px-4 mt-6">
        <div className="flex items-center gap-2 mb-3">
          <Calendar size={15} style={{ color: '#8b1a1a' }} />
          <h3 className="text-sm font-bold text-gray-700">Recent History</h3>
        </div>

        {!loading && recentDays.length === 0 ? (
          <div className="text-center py-8 text-gray-400">
            <Clock size={32} className="mx-auto mb-2 opacity-30" />
            <p className="text-sm">No attendance records yet</p>
          </div>
        ) : (
          <div className="space-y-2">
            {recentDays.map((rec, i) => {
              const verified = rec.status === 'verified' || rec.status === 'approved';
              const editable = !verified;
              const status = attendanceStatus(rec);
              return (
                <motion.div
                  key={rec.id}
                  className="rounded-2xl p-4 flex items-center justify-between"
                  style={{ background: 'white', boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.05 }}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className="w-10 h-10 rounded-xl flex-shrink-0 flex items-center justify-center"
                      style={{ background: status.background }}
                    >
                      <Clock size={16} style={{ color: status.color }} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-800">
                        {new Date(rec.attendance_date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
                      </p>
                      <p className="text-xs text-gray-400">
                        {formatTime(rec.in_time) ?? '--'} {rec.out_time ? `→ ${formatTime(rec.out_time)}` : '(not checked out)'}
                        {rec.job_posts?.title && <span className="ml-1">· {rec.job_posts.title}</span>}
                      </p>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        {editable && <button onClick={() => openEditRecord(rec)} className="text-[10px] font-semibold text-blue-700">Edit attendance</button>}
                        {coordinateLink(rec.check_in_latitude, rec.check_in_longitude) && (
                          <a href={coordinateLink(rec.check_in_latitude, rec.check_in_longitude)!} target="_blank" rel="noreferrer" className="text-[10px] text-blue-600">Check-in GPS</a>
                        )}
                        {rec.check_in_location_name && <span className="text-[10px] text-slate-500">{rec.check_in_location_name}</span>}
                        {coordinateLink(rec.check_out_latitude, rec.check_out_longitude) && (
                          <a href={coordinateLink(rec.check_out_latitude, rec.check_out_longitude)!} target="_blank" rel="noreferrer" className="text-[10px] text-blue-600">Check-out GPS</a>
                        )}
                        {rec.check_out_location_name && <span className="text-[10px] text-slate-500">{rec.check_out_location_name}</span>}
                        {rec.checkout_method === 'automatic' && <span className="text-[10px] text-purple-600">Auto checkout</span>}
                        {rec.entry_mode === 'historical_manual' && <span className="text-[10px] text-amber-600">Manual past entry</span>}
                      </div>
                      <EmployerDecision record={rec} />
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0 ml-2">
                    <div className="text-sm font-bold" style={{ color: '#0f1e3c' }}>{formatHours(rec.total_hours) || '--'}</div>
                    <div
                      className="text-xs font-medium px-2 py-0.5 rounded-full mt-0.5"
                      style={{
                        background: status.background,
                        color: status.color,
                      }}
                    >
                      {status.label}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      <AnimatePresence>
        {requestPrompt && showRequestModal && (
          <motion.div className="fixed inset-0 z-[95] grid place-items-center bg-black/40 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => !requestSaving && setShowRequestModal(false)}>
            <motion.form onSubmit={submitAttendanceRequest} className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl" initial={{ scale: .96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} onClick={event => event.stopPropagation()}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-gray-900">Request attendance</h3>
                  <p className="mt-1 text-xs text-gray-500">{requestPrompt.type === 'in' ? 'Check-in' : 'Check-out'} could not be marked from your current location.</p>
                </div>
                <button type="button" onClick={() => setShowRequestModal(false)} className="p-2 rounded-lg bg-gray-50 text-gray-500"><X size={15} /></button>
              </div>
              <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{requestPrompt.reason}</p>
              {requestPrompt.position && (
                <p className="mt-2 text-[11px] text-gray-500">Device: {requestPrompt.position.locationName}</p>
              )}
              <label className="mt-3 block text-xs font-semibold text-gray-600">
                Message to employer
                <textarea
                  value={requestMessage}
                  onChange={event => setRequestMessage(event.target.value)}
                  rows={4}
                  placeholder="Explain why attendance should be approved for this location exception."
                  className="mt-1 w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm resize-none"
                />
              </label>
              <button type="submit" disabled={requestSaving || requestMessage.trim().length < 5} className="mt-4 w-full rounded-xl bg-[#0f1e3c] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{requestSaving ? 'Submitting...' : 'Submit request'}</button>
            </motion.form>
          </motion.div>
        )}
        {editingRecord && (
          <motion.div className="fixed inset-0 z-[90] grid place-items-center bg-black/40 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => !editSaving && setEditingRecord(null)}>
            <motion.form onSubmit={saveEdit} className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl" initial={{ scale: .96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} onClick={event => event.stopPropagation()}>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-gray-900">Edit attendance</h3>
                  <p className="text-xs text-gray-400">{new Date(editingRecord.attendance_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                </div>
                <button type="button" onClick={() => setEditingRecord(null)} className="p-2 rounded-lg bg-gray-50 text-gray-500"><X size={15} /></button>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <label className="text-xs font-semibold text-gray-600">
                  Check-in time
                  <input type="time" value={editIn} onChange={event => setEditIn(event.target.value)} className="mt-1 w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm" />
                </label>
                <label className="text-xs font-semibold text-gray-600">
                  Check-out time
                  <input type="time" value={editOut} onChange={event => setEditOut(event.target.value)} className="mt-1 w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm" />
                </label>
              </div>
              <label className="mt-3 block text-xs font-semibold text-gray-600">
                Reason / remarks
                <textarea value={editRemarks} onChange={event => setEditRemarks(event.target.value)} rows={2} placeholder="Why are you editing this attendance?" className="mt-1 w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm resize-none" />
              </label>
              <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] text-amber-700">Edited attendance will be sent again for employer approval.</p>
              <button type="submit" disabled={editSaving || !editIn || !editOut} className="mt-4 w-full rounded-xl bg-[#0f1e3c] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{editSaving ? 'Saving...' : 'Save changes'}</button>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
