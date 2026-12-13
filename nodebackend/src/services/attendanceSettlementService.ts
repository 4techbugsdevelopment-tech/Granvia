import { HttpError } from '../utils/http';

export type AttendancePaymentFrequency = 'daily' | 'hourly' | 'weekly' | 'monthly' | 'custom' | 'unsupported';

export type AttendanceSettlementInput = {
  paymentType: string | null | undefined;
  totalHours: number | string | { toString(): string } | null | undefined;
  jobAmount: number | string | { toString(): string } | null | undefined;
  structuredNetAmount?: number | string | { toString(): string } | null;
  dailyRate?: number | string | { toString(): string } | null;
  hourlyRate?: number | string | { toString(): string } | null;
};

export type AttendanceSettlementDecision = {
  frequency: AttendancePaymentFrequency;
  workflow: 'attendance' | 'payroll' | 'unsupported';
  amount: number | null;
  reason: string;
};

const money = (value: number) => Math.round(value * 100) / 100;
const numeric = (value: AttendanceSettlementInput['jobAmount']) => Number(value ?? 0);

export function classifyAttendancePaymentType(paymentType: string | null | undefined): AttendancePaymentFrequency {
  const normalized = String(paymentType ?? '').trim().toLowerCase();
  if (!normalized) return 'unsupported';
  if (normalized.startsWith('daily') || normalized.includes('per day') || normalized.includes('day wage')) return 'daily';
  if (normalized.startsWith('hourly') || normalized.includes('per hour') || normalized.includes('hour wage')) return 'hourly';
  if (normalized.startsWith('weekly') || normalized.includes('per week') || normalized.includes('week salary')) return 'weekly';
  if (normalized.startsWith('monthly') || normalized.includes('per month') || normalized.includes('month salary')) return 'monthly';
  if (normalized.startsWith('custom') || normalized.includes('custom duration')) return 'custom';
  return 'unsupported';
}

/**
 * Authoritative decision for whether one approved attendance record may create
 * an attendance wallet settlement. Weekly and Monthly compensation is owned by
 * the full-period payroll workflow; no divisor is invented here.
 */
export function resolveAttendanceSettlement(input: AttendanceSettlementInput): AttendanceSettlementDecision {
  const frequency = classifyAttendancePaymentType(input.paymentType);

  if (frequency === 'weekly' || frequency === 'monthly' || frequency === 'custom') {
    return {
      frequency,
      workflow: 'payroll',
      amount: null,
      reason: `${frequency[0].toUpperCase()}${frequency.slice(1)} compensation is settled only by a completed full-period payroll.`,
    };
  }

  if (frequency === 'unsupported') {
    return {
      frequency,
      workflow: 'unsupported',
      amount: null,
      reason: `Payment type "${String(input.paymentType ?? '').trim() || 'missing'}" has no approved attendance settlement policy.`,
    };
  }

  if (frequency === 'hourly') {
    const rate = numeric(input.hourlyRate) || numeric(input.jobAmount);
    const hours = numeric(input.totalHours);
    if (rate <= 0) throw new HttpError(422, 'Associate hourly rate or job hourly amount is required before attendance can be settled.');
    if (hours <= 0) throw new HttpError(422, 'Positive recorded attendance hours are required before hourly attendance can be settled.');
    return {
      frequency,
      workflow: 'attendance',
      amount: money(rate * hours),
      reason: 'Hourly settlement uses the recorded hours, so partial days and overtime follow actual approved hours.',
    };
  }

  const structuredNet = numeric(input.structuredNetAmount);
  if (structuredNet > 0) {
    return {
      frequency,
      workflow: 'attendance',
      amount: money(structuredNet),
      reason: 'Daily structured settlement uses the approved net amount for the Daily salary structure.',
    };
  }

  const configuredDailyRate = numeric(input.dailyRate);
  const amount = configuredDailyRate > 0 ? configuredDailyRate : numeric(input.jobAmount);
  if (amount <= 0) throw new HttpError(422, 'Associate daily rate or job daily amount is required before attendance can be settled.');
  return {
    frequency,
    workflow: 'attendance',
    amount: money(amount),
    reason: configuredDailyRate > 0 ? 'Daily settlement uses the Associate daily rate.' : 'Daily settlement uses the job daily amount.',
  };
}

export function attendancePayableAmount(input: AttendanceSettlementInput) {
  const decision = resolveAttendanceSettlement(input);
  if (decision.workflow === 'payroll') {
    const period = decision.frequency === 'weekly' ? 'week' : decision.frequency === 'monthly' ? 'month' : 'configured Custom duration';
    throw new HttpError(422, `${decision.frequency[0].toUpperCase()}${decision.frequency.slice(1)} jobs must be settled through a completed full-${period} payroll period. Attendance approval cannot create a daily wallet payout.`);
  }
  if (decision.workflow === 'unsupported' || decision.amount == null) {
    throw new HttpError(422, `${decision.reason} Configure a supported Daily, Hourly, Weekly, Monthly or Custom policy before approval.`);
  }
  return decision.amount;
}
