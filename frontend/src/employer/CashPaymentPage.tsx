// Employer: in-cash payment with Associate OTP confirmation backed by payment APIs.
import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Banknote, X, ShieldCheck } from 'lucide-react';
import { listEmployerApplications } from '../services/applicationService';
import { confirmCashPaymentOtp, createPaymentRecord, listEmployerPayments, requestCashPaymentOtp } from '../services/paymentService';
import { getErrorMessage } from '../services/apiErrors';
import { useAppLayout } from '../subadmin/ui';

export default function CashPaymentPage({ company }: { company?: { id: string; company_name?: string } }) {
  const layout = useAppLayout();
  const [payments, setPayments] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [paying, setPaying] = useState(false);
  const [applicationId, setApplicationId] = useState('');
  const [amount, setAmount] = useState('');
  const [step, setStep] = useState<'form' | 'otp' | 'done'>('form');
  const [otp, setOtp] = useState('');
  const [paymentId, setPaymentId] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [devOtp, setDevOtp] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const [paymentRows, applicationRows] = await Promise.all([
        listEmployerPayments(company?.id),
        listEmployerApplications(company?.id),
      ]);
      setPayments((paymentRows ?? []).filter((row: any) => !row.payment_method || row.payment_method === 'cash'));
      const eligibleApps = (applicationRows ?? []).filter((row: any) => ['hired', 'joined', 'accepted'].includes(String(row.status ?? '').toLowerCase()));
      setApplications(eligibleApps);
      if (!applicationId && eligibleApps[0]?.id) setApplicationId(eligibleApps[0].id);
    } catch (cause) {
      setError(getErrorMessage(cause, 'Unable to load cash payments.'));
    }
  };

  useEffect(() => { void load(); }, [company?.id]);

  const selectedApplication = useMemo(
    () => applications.find(row => row.id === applicationId) ?? null,
    [applications, applicationId]
  );

  const coins = (n: number) => `${Number(n || 0).toLocaleString('en-IN')} 🪙`;

  const sendOtp = async () => {
    if (!selectedApplication || Number(amount) <= 0) return;
    setBusy(true);
    setError('');
    try {
      const created = await createPaymentRecord({
        guard_user_id: selectedApplication.guard_user_id,
        job_id: selectedApplication.job_id,
        application_id: selectedApplication.id,
        amount: Number(amount),
        payment_method: 'cash',
      });
      const otpRes = await requestCashPaymentOtp(created.id);
      setPaymentId(created.id);
      setSentTo(otpRes.sent_to);
      setDevOtp(otpRes.dev_otp);
      setStep('otp');
    } catch (cause) {
      setError(getErrorMessage(cause, 'Unable to initiate cash payment OTP.'));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!paymentId || otp.length !== 6) return;
    setBusy(true);
    setError('');
    try {
      await confirmCashPaymentOtp(paymentId, otp);
      await load();
      setStep('done');
    } catch (cause) {
      setError(getErrorMessage(cause, 'Invalid OTP or unable to confirm payment.'));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setPaying(false);
    setStep('form');
    setAmount('');
    setOtp('');
    setPaymentId('');
    setSentTo('');
    setDevOtp(undefined);
    setError('');
  };

  return (
    <motion.div className="p-4 md:p-6 max-w-4xl" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: '#0f1e3c' }}>Cash Payments</h1>
          <p className="text-sm text-gray-500 mt-0.5">Pay associates in cash with OTP confirmation</p>
        </div>
        <button onClick={() => setPaying(true)} disabled={!applications.length} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-50" style={{ background: 'linear-gradient(135deg, #0f1e3c, #1a2d50)' }}>
          <Banknote size={15} /> New Cash Payment
        </button>
      </div>

      {error && <div role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <div className={layout === 'mobile' ? 'space-y-3' : 'hidden'}>
        {payments.map(p => (
          <div key={p.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div><p className="font-semibold text-gray-900">{p.guard_profiles?.full_name ?? 'Associate'}</p><p className="text-xs text-gray-500">{p.job_posts?.title ?? 'Job'}</p></div>
              <p className="font-bold text-green-700">{coins(p.amount)}</p>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3 border-t border-gray-100 pt-3">
              <p className="text-xs text-gray-500">{p.created_at ? new Date(p.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '--'}</p>
              <span className="flex w-fit items-center gap-1 rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-700 capitalize"><ShieldCheck size={12} /> {p.payment_status}</span>
            </div>
          </div>
        ))}
        {payments.length === 0 && <p className="py-8 text-center text-sm text-gray-400">No cash payments recorded.</p>}
      </div>

      <div className={layout === 'mobile' ? 'hidden' : 'rounded-2xl overflow-hidden'} style={{ background: 'white', boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
        <div>
          <table className="w-full">
            <thead><tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>{['Associate', 'Job', 'Amount', 'Date', 'Status'].map(h => <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">{h}</th>)}</tr></thead>
            <tbody>
              {payments.map(p => (
                <tr key={p.id} className="border-b border-gray-50 hover:bg-gray-50/60">
                  <td className="px-4 py-3.5 text-sm font-semibold text-gray-900">{p.guard_profiles?.full_name ?? 'Associate'}</td>
                  <td className="px-4 py-3.5 text-sm text-gray-600">{p.job_posts?.title ?? '--'}</td>
                  <td className="px-4 py-3.5 text-sm font-bold" style={{ color: '#166534' }}>{coins(p.amount)}</td>
                  <td className="px-4 py-3.5 text-xs text-gray-500">{p.created_at ? new Date(p.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '--'}</td>
                  <td className="px-4 py-3.5">
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full flex items-center gap-1 w-fit capitalize" style={{ color: '#166534', background: '#dcfce7' }}>
                      <ShieldCheck size={12} /> {p.payment_status}
                    </span>
                  </td>
                </tr>
              ))}
              {payments.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-gray-400">No cash payments recorded.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <AnimatePresence>
        {paying && (
          <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.4)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={reset}>
            <motion.div className="w-full max-w-md rounded-2xl bg-white p-6" initial={{ scale: 0.95 }} animate={{ scale: 1 }} onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-4"><h2 className="text-lg font-bold text-gray-900">Cash Payment</h2><button onClick={reset} className="text-gray-400"><X size={18} /></button></div>

              {step === 'form' && (
                <>
                  <label className="block text-xs font-semibold text-gray-500 mb-1">Associate & Job</label>
                  <select value={applicationId} onChange={e => setApplicationId(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl text-sm outline-none mb-3" style={{ border: '1.5px solid #e2e8f0', background: '#f8fafc' }}>
                    {applications.map(app => <option key={app.id} value={app.id}>{app.guard_profiles?.full_name ?? 'Associate'} · {app.job_posts?.title ?? 'Job'}</option>)}
                  </select>
                  <label className="block text-xs font-semibold text-gray-500 mb-1">Amount (Granvia Coin)</label>
                  <input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="e.g. 960"
                    className="w-full px-3.5 py-2.5 rounded-xl text-sm outline-none mb-4" style={{ border: '1.5px solid #e2e8f0', background: '#f8fafc' }} />
                  <button onClick={() => void sendOtp()} disabled={busy || !selectedApplication || !amount || Number(amount) <= 0}
                    className="w-full py-3 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={{ background: 'linear-gradient(135deg, #0f1e3c, #1a2d50)' }}>
                    {busy ? 'Sending OTP…' : 'Send OTP to Associate'}
                  </button>
                </>
              )}

              {step === 'otp' && (
                <div className="text-center">
                  <p className="text-sm text-gray-600 mb-1">OTP sent to <span className="font-semibold">{sentTo || selectedApplication?.guard_profiles?.full_name}</span></p>
                  <p className="text-xs text-gray-400 mb-4">Ask the associate for the code to confirm they received {coins(Number(amount))}{devOtp ? ` (dev: ${devOtp})` : ''}</p>
                  <input value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit OTP"
                    className="w-48 px-3.5 py-2.5 rounded-xl text-sm outline-none text-center mx-auto block mb-4" style={{ border: '1.5px solid #e2e8f0', background: '#f8fafc' }} />
                  <button onClick={() => void confirm()} disabled={busy || otp.length !== 6}
                    className="px-6 py-3 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={{ background: 'linear-gradient(135deg, #0f1e3c, #1a2d50)' }}>
                    {busy ? 'Confirming…' : 'Confirm Payment'}
                  </button>
                </div>
              )}

              {step === 'done' && (
                <div className="text-center py-4">
                  <ShieldCheck size={40} className="mx-auto text-green-600 mb-2" />
                  <p className="font-bold text-gray-900">Cash Payment Confirmed</p>
                  <p className="text-xs text-gray-500 mt-1">{coins(Number(amount))} verified via Associate OTP.</p>
                  <button onClick={reset} className="mt-4 px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold">Done</button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
