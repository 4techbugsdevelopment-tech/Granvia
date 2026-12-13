// NotificationsScreen — guard notifications (live: /me/notifications)
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Bell, Briefcase, Wallet, ShieldCheck, Info, CheckCheck, Loader2, RefreshCw } from 'lucide-react';
import { downloadHiringDocument, listMyNotifications, markNotificationRead, resolveNotificationDestination, type HiringDocument } from '../../services/notificationService';

type Kind = 'job' | 'payment' | 'verification' | 'system';

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  time: string;
  read: boolean;
  kind: Kind;
  type: string;
  documentType: HiringDocument | null;
  applicationId: string | null;
  verificationRequired: boolean;
  employerDetails: EmployerNotificationDetails | null;
}

interface EmployerNotificationDetails {
  employer: string;
  address: string;
  mapLink: string;
  remarks: string;
  message: string;
}

const ICONS: Record<Kind, JSX.Element> = {
  job: <Briefcase size={16} />,
  payment: <Wallet size={16} />,
  verification: <ShieldCheck size={16} />,
  system: <Info size={16} />,
};
const COLORS: Record<Kind, string> = {
  job: '#1d4ed8', payment: '#166534', verification: '#7c2d12', system: '#0f1e3c',
};

function kindFromType(type?: string): Kind {
  const t = (type ?? '').toLowerCase();
  if (t.includes('job') || t.includes('application') || t.includes('offer') || t.includes('interview')) return 'job';
  if (t.includes('pay') || t.includes('wallet') || t.includes('invoice')) return 'payment';
  if (t.includes('verif') || t.includes('document') || t.includes('aadhaar')) return 'verification';
  return 'system';
}

function relativeTime(iso?: string): string {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const s = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? '1 day ago' : `${d} days ago`;
}

function fieldValues(message: string, label: string): string[] {
  const pattern = new RegExp(`${label}\\s*:\\s*(.*?)(?=\\s+(?:Employer|Address|Google Maps|Remarks)\\s*:|$)`, 'gi');
  return [...message.matchAll(pattern)].map(match => match[1].trim()).filter(Boolean);
}

function employerDetailsFromNotification(n: any): EmployerNotificationDetails | null {
  const type = String(n.type ?? '');
  const message = String(n.message ?? n.body ?? '');
  if (!type.startsWith('interview_scheduled')) return null;
  const employer = fieldValues(message, 'Employer')[0] || 'Employer';
  const addresses = fieldValues(message, 'Address');
  const address = addresses.reverse().find(value => value.toLowerCase() !== 'address not available') || addresses[0] || 'Address not available';
  const remarks = fieldValues(message, 'Remarks').find(value => !/Address\s*:/i.test(value)) || '';
  return {
    employer,
    address,
    mapLink: fieldValues(message, 'Google Maps')[0] || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([employer, address].filter(Boolean).join(', '))}`,
    remarks,
    message,
  };
}

function NotificationBody({ notification }: { notification: NotificationItem }) {
  if (!notification.employerDetails) {
    return <>{notification.body}</>;
  }

  const details = notification.employerDetails;
  return (
    <span className="leading-snug">
      <span>{notification.body.split(/\s+(?:Employer|Address|Google Maps|Remarks)\s*:/i)[0].trim()}</span>
      {'\n'}Employer: {details.employer}
      {'\n'}Address:{' '}
      <a
        href={details.mapLink}
        target="_blank"
        rel="noreferrer"
        onClick={(event) => event.stopPropagation()}
        className="font-semibold text-blue-700 underline underline-offset-2"
      >
        {details.address}
      </a>
      {details.remarks && <>{'\n'}Remarks: {details.remarks}</>}
    </span>
  );
}

function mapNotification(n: any): NotificationItem {
  return {
    id: n.id,
    title: n.title ?? 'Notification',
    body: n.message ?? n.body ?? '',
    time: relativeTime(n.created_at),
    read: Boolean(n.is_read),
    kind: kindFromType(n.type),
    type: n.type ?? '',
    documentType: n.type?.startsWith('hiring_offer_letter:') ? 'offer-letter' : n.type?.startsWith('hiring_employment_agreement:') ? 'employment-agreement' : null,
    applicationId: n.type?.startsWith('hiring_offer_letter:') ? String(n.type).split(':')[1] || null : null,
    verificationRequired: n.type?.startsWith('hiring_verification_required:'),
    employerDetails: employerDetailsFromNotification(n),
  };
}

export default function NotificationsScreen({ onNavigate }: { onNavigate?: (screen: string) => void }) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [employerDetails, setEmployerDetails] = useState<EmployerNotificationDetails | null>(null);
  const [navigationNotice, setNavigationNotice] = useState('');

  const load = async (manual = false) => {
    if (manual) setRefreshing(true); else setLoading(true);
    let active = true;
    try {
      const data = await listMyNotifications();
      if (active) { setItems((data ?? []).map(mapNotification)); setError(null); }
    } catch (e: any) {
      if (active) setError(e?.response?.data?.message || e.message);
    } finally {
      if (manual) setRefreshing(false); else setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const markRead = async (id: string) => {
    const target = items.find((n) => n.id === id);
    if (!target || target.read) return;
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    try {
      await markNotificationRead(id);
    } catch {
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: false } : n)));
    }
  };

  const markAllRead = async () => {
    const unreadIds = items.filter((n) => !n.read).map((n) => n.id);
    if (unreadIds.length === 0) return;
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    await Promise.allSettled(unreadIds.map((id) => markNotificationRead(id)));
  };

  const unread = items.filter((n) => !n.read).length;

  const openNotification = async (notification: NotificationItem) => {
    await markRead(notification.id);
    if (!onNavigate) return;
    try {
      const resolved = await resolveNotificationDestination(notification.id);
      if (!resolved.available || !resolved.destination) {
        setNavigationNotice(resolved.reason || 'The linked record is unavailable.');
        return;
      }
      setNavigationNotice('');
      onNavigate(resolved.destination.page);
    } catch {
      setNavigationNotice('The linked record could not be opened.');
    }
  };

  return (
    <div className="pb-6">
      <div
        className="px-4 pt-5 pb-6"
        style={{ background: 'linear-gradient(135deg, #0f1e3c, #1a2d50)', paddingTop: 'max(20px, env(safe-area-inset-top, 20px))' }}
      >
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-white font-bold text-xl mb-1">Notifications</h1>
            <p className="text-blue-200 text-xs">{unread} unread</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => void load(true)} className="flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold text-white" style={{ background: 'rgba(255,255,255,0.12)' }}><RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} /> Refresh</button>
            {unread > 0 && <button onClick={markAllRead} className="flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold text-white" style={{ background: 'rgba(255,255,255,0.12)' }}><CheckCheck size={13} /> Mark all read</button>}
          </div>
        </div>
      </div>

      <div className="px-4 mt-4 space-y-2">
        {navigationNotice && <p role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-800">{navigationNotice}</p>}
        {loading && (
          <div className="text-center py-16 text-gray-400">
            <Loader2 size={28} className="mx-auto mb-3 animate-spin opacity-60" />
            <p className="text-sm">Loading notifications…</p>
          </div>
        )}

        {!loading && error && (
          <div className="text-center py-16 text-red-400">
            <Bell size={40} className="mx-auto mb-3 opacity-30" />
            <p className="text-sm">{error}</p>
          </div>
        )}

        {!loading && !error && items.map((n, i) => (
          <motion.div
            key={n.id}
            onClick={() => void openNotification(n)}
            className="w-full flex gap-3 items-start rounded-2xl p-4 text-left"
            style={{ background: n.read ? 'white' : '#f0f6ff', boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}
            initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}
          >
            <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ background: `${COLORS[n.kind]}15`, color: COLORS[n.kind] }}>
              {ICONS[n.kind]}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-sm font-bold text-gray-900">{n.title}</p>
                {!n.read && <span className="w-2 h-2 rounded-full bg-blue-500 flex-shrink-0" />}
              </div>
              <p className="text-xs text-gray-500 mt-0.5 leading-snug"><NotificationBody notification={n} /></p>
              <p className="text-xs text-gray-400 mt-1">{n.time}</p>
              {n.employerDetails && <button onClick={(event) => { event.stopPropagation(); void markRead(n.id); setEmployerDetails(n.employerDetails); }} className="mt-3 rounded-xl bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700">View employer details</button>}
              {(n.type === 'associate_verification' || n.verificationRequired) && <button onClick={(event) => { event.stopPropagation(); void markRead(n.id); window.dispatchEvent(new CustomEvent('granvia:navigate-profile')); }} className="mt-3 rounded-xl bg-[#0f1e3c] px-3 py-2 text-xs font-semibold text-white">Complete verification</button>}
              {n.documentType && <button onClick={(event) => { event.stopPropagation(); void markRead(n.id); void downloadHiringDocument(n.documentType as HiringDocument, n.applicationId ?? undefined); }} className="mt-3 text-xs font-semibold text-blue-700 underline underline-offset-2">Click here to download {n.documentType === 'offer-letter' ? 'your offer letter' : 'the employment agreement'}</button>}
            </div>
          </motion.div>
        ))}

        {!loading && !error && items.length === 0 && (
          <div className="text-center py-16 text-gray-400">
            <Bell size={40} className="mx-auto mb-3 opacity-30" />
            <p className="text-sm">No notifications</p>
          </div>
        )}
      </div>

      {employerDetails && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-black/40 p-4" onClick={() => setEmployerDetails(null)}>
          <motion.div
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-gray-900">Employer details</h2>
            <div className="mt-4 space-y-3">
              <div className="flex items-start justify-between gap-4 rounded-xl bg-gray-50 p-3">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Employer</span>
                <span className="text-right text-sm font-semibold text-gray-900">{employerDetails.employer}</span>
              </div>
              <div className="flex items-start justify-between gap-4 rounded-xl bg-gray-50 p-3">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Address</span>
                <a href={employerDetails.mapLink} target="_blank" rel="noreferrer" className="text-right text-sm font-semibold text-blue-700 underline underline-offset-2">{employerDetails.address}</a>
              </div>
            </div>
            <button onClick={() => setEmployerDetails(null)} className="mt-5 w-full rounded-xl bg-[#0f1e3c] px-4 py-3 text-sm font-semibold text-white">Close</button>
          </motion.div>
        </div>
      )}
    </div>
  );
}
