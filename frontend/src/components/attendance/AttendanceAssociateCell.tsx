import { useState } from 'react';
import { Info, UserRound } from 'lucide-react';

type Props = { record: any };

function value(input: unknown) {
  return input == null || String(input).trim() === '' ? 'Not recorded' : String(input);
}

export default function AttendanceAssociateCell({ record }: Props) {
  const [open, setOpen] = useState(false);
  const profile = record.guard_profile ?? record.guard_profiles ?? null;
  const allocation = record.allocation ?? {};
  const name = profile?.full_name ?? 'Associate';
  const employeeId = profile?.employee_id ?? profile?.id ?? record.guard_user_id ?? '';
  const avatar = profile?.avatar_url ?? null;

  return (
    <div className="relative min-w-56">
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full bg-slate-100 text-slate-400">
          {avatar ? <img src={avatar} alt={`${name} profile`} className="h-full w-full object-cover" /> : <UserRound size={20} aria-label="Default profile avatar" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="break-words text-sm font-semibold text-gray-900">{name}</span>
            <button
              type="button"
              aria-label={`View allocation details for ${name}`}
              aria-expanded={open}
              onClick={() => setOpen(value => !value)}
              onMouseEnter={() => setOpen(true)}
              onMouseLeave={() => setOpen(false)}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-blue-600 hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-blue-300"
            >
              <Info size={15} />
            </button>
          </div>
          <p className="text-[10px] text-gray-400">Employee ID: {employeeId || 'Not assigned'}</p>
          <p className="mt-0.5 text-[11px] text-gray-600">{value(allocation.site_name)}</p>
          <p className="text-[11px] text-gray-500">{value(allocation.designation ?? allocation.job_title)}</p>
        </div>
      </div>

      {open && (
        <div
          role="dialog"
          aria-label={`${name} allocation details`}
          className="absolute left-10 top-8 z-30 w-72 rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-2xl"
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
        >
          <div className="mb-2 flex items-center justify-between gap-2"><strong className="text-slate-900">Attendance allocation</strong><button type="button" onClick={() => setOpen(false)} className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-slate-100 sm:hidden">Close</button></div>
          <dl className="grid grid-cols-[7rem_1fr] gap-x-2 gap-y-1.5 text-slate-600">
            <dt className="font-semibold text-slate-500">Job title</dt><dd>{value(allocation.job_title)}</dd>
            <dt className="font-semibold text-slate-500">Company</dt><dd>{value(allocation.company_name)}</dd>
            <dt className="font-semibold text-slate-500">Allocated site</dt><dd>{value(allocation.site_name)}</dd>
            <dt className="font-semibold text-slate-500">Designation</dt><dd>{value(allocation.designation)}</dd>
            <dt className="font-semibold text-slate-500">Start date</dt><dd>{allocation.employment_start_date ? new Date(allocation.employment_start_date).toLocaleDateString('en-IN') : 'Not recorded'}</dd>
            <dt className="font-semibold text-slate-500">Shift</dt><dd>{[allocation.shift_type, allocation.duty_hours].filter(Boolean).join(' · ') || 'Not recorded'}</dd>
          </dl>
          <p className="mt-3 border-t border-slate-100 pt-2 text-[10px] leading-relaxed text-slate-400">This allocation is resolved from the attendance record's job and site references, so historical rows retain their recorded site where it is still available.</p>
        </div>
      )}
    </div>
  );
}
