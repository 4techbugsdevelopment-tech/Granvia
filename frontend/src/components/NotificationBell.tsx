import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, RefreshCw, ShieldCheck } from 'lucide-react';
import { downloadHiringDocument, listMyNotifications, markNotificationRead, resolveNotificationDestination, type HiringDocument, type NotificationDestination } from '../services/notificationService';

interface NotificationBellProps {
  onCompleteVerification?: () => void;
  dark?: boolean;
  onNavigate?: (destination: NotificationDestination) => void;
}

export default function NotificationBell({ onCompleteVerification, dark = false, onNavigate }: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  const [navigationNotice, setNavigationNotice] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);

  const refresh = async () => {
    setLoading(true);
    try {
      setItems((await listMyNotifications()) ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void refresh(); }, []);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && containerRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [open]);

  const unread = items.filter(item => !item.is_read).length;
  const read = async (item: any) => {
    if (item.is_read) return;
    setItems(current => current.map(row => row.id === item.id ? { ...row, is_read: true } : row));
    await markNotificationRead(item.id);
  };

  const openNotification = async (item: any) => {
    await read(item);
    if (!onNavigate) return;
    try {
      const resolved = await resolveNotificationDestination(item.id);
      if (!resolved.available || !resolved.destination) {
        setNavigationNotice(resolved.reason || 'The linked record is unavailable.');
        return;
      }
      setOpen(false);
      onNavigate(resolved.destination);
    } catch {
      setNavigationNotice('The linked record could not be opened.');
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        onClick={() => { setOpen(value => !value); void refresh(); }}
        className={`relative rounded-xl p-2 transition-colors ${dark ? 'text-white/80 hover:bg-white/10' : 'text-gray-400 hover:bg-gray-100'}`}
        aria-label="Notifications"
      >
        <Bell size={18} />
        {unread > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500" />}
      </button>
      {open && (
        <div className="fixed left-3 right-3 top-[calc(env(safe-area-inset-top,0px)+4.25rem)] z-[90] max-h-[calc(100vh-6rem)] overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl sm:absolute sm:left-auto sm:right-0 sm:top-12 sm:max-h-none sm:w-96">
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
            <div><p className="text-sm font-bold text-gray-900">Notifications</p><p className="text-xs text-gray-400">{unread} unread</p></div>
            <div className="flex items-center gap-1">
              <button onClick={() => void refresh()} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100" title="Refresh notifications" aria-label="Refresh notifications">
                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              </button>
              {unread > 0 && <button onClick={() => Promise.all(items.filter(item => !item.is_read).map(item => read(item)))} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100" title="Mark all read" aria-label="Mark all read"><CheckCheck size={15} /></button>}
            </div>
          </div>
          <div className="max-h-[calc(100vh-11rem)] overflow-y-auto p-2 sm:max-h-80">
            {navigationNotice && <p role="status" className="mx-1 mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{navigationNotice}</p>}
            {items.length === 0 && <p className="px-3 py-8 text-center text-xs text-gray-400">No notifications</p>}
            {items.map(item => {
              const verification = item.type === 'associate_verification';
              const documentType: HiringDocument | null = item.type?.startsWith('hiring_offer_letter:')
                ? 'offer-letter'
                : item.type?.startsWith('hiring_employment_agreement:') ? 'employment-agreement' : null;
              const applicationId = documentType ? item.type.split(':')[1] : undefined;
              return <div key={item.id} onClick={() => void openNotification(item)} className={`cursor-pointer rounded-xl p-3 ${item.is_read ? '' : 'bg-blue-50'}`}>
                <div className="flex gap-2">
                  {verification && <ShieldCheck size={16} className="mt-0.5 shrink-0 text-amber-700" />}
                  <div className="min-w-0"><p className="break-words text-xs font-bold text-gray-900">{item.title}</p><p className="mt-1 break-words text-xs leading-snug text-gray-600">{item.message}</p><p className="mt-1 text-[10px] text-gray-400">{item.created_at ? new Date(item.created_at).toLocaleString('en-IN') : ''}</p>
                    {verification && onCompleteVerification && <button onClick={(event) => { event.stopPropagation(); void read(item); onCompleteVerification(); }} className="mt-2 rounded-lg bg-[#0f1e3c] px-2.5 py-1.5 text-[11px] font-semibold text-white">Review profile</button>}
                    {documentType && <button onClick={(event) => { event.stopPropagation(); void read(item); void downloadHiringDocument(documentType, applicationId); }} className="mt-2 max-w-full break-words text-left text-xs font-semibold text-blue-700 underline underline-offset-2">Click here to download {documentType === 'offer-letter' ? 'your offer letter' : 'the employment agreement'}</button>}
                  </div>
                </div>
              </div>;
            })}
          </div>
        </div>
      )}
    </div>
  );
}
