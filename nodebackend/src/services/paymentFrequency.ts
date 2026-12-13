import { HttpError } from '../utils/http';

export type PeriodPaymentFrequency = 'Weekly' | 'Monthly' | 'Custom';

const dateKey = (value: Date) => value.toISOString().slice(0, 10);

export function payrollPeriodFrequency(periodStart: Date, periodEnd: Date, configuredFrequency?: string | null, customDurationDays?: number | null): PeriodPaymentFrequency {
  const start = new Date(`${dateKey(periodStart)}T00:00:00.000Z`);
  const end = new Date(`${dateKey(periodEnd)}T00:00:00.000Z`);
  const inclusiveDays = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  const configured = String(configuredFrequency ?? '').trim().toLowerCase();

  if (configured === 'custom') {
    if (!Number.isInteger(customDurationDays) || Number(customDurationDays) < 1 || Number(customDurationDays) > 366) {
      throw new HttpError(422, 'Custom payroll requires a configured duration from 1 to 366 days.');
    }
    if (inclusiveDays !== customDurationDays) {
      throw new HttpError(422, `This Custom payroll period must contain exactly ${customDurationDays} calendar days.`);
    }
    return 'Custom';
  }
  if (inclusiveDays === 7) return 'Weekly';

  const lastOfMonth = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
  if (start.getUTCDate() === 1 && dateKey(end) === dateKey(lastOfMonth)) return 'Monthly';

  throw new HttpError(422, 'A payroll period must be exactly seven calendar days for Weekly jobs, one complete calendar month for Monthly jobs, or an explicitly configured Custom duration. Partial-period proration is not configured.');
}

export function assertCustomPeriodAligned(periodStart: Date, periodEnd: Date, commencementDate: Date | null, customDurationDays: number | null) {
  if (!commencementDate) throw new HttpError(422, 'Custom-duration jobs require a commencement date.');
  const duration = Number(customDurationDays);
  if (!Number.isInteger(duration) || duration < 1 || duration > 366) throw new HttpError(422, 'Custom-duration jobs require 1 to 366 configured payment days.');
  payrollPeriodFrequency(periodStart, periodEnd, 'Custom', duration);
  const commencement = new Date(`${dateKey(commencementDate)}T00:00:00.000Z`);
  const start = new Date(`${dateKey(periodStart)}T00:00:00.000Z`);
  const elapsedDays = Math.round((start.getTime() - commencement.getTime()) / 86_400_000);
  if (elapsedDays < 0 || elapsedDays % duration !== 0) {
    throw new HttpError(422, `The Custom payroll period must start on a ${duration}-day boundary calculated from the job commencement date.`);
  }
}

export function assertPayrollPeriodClosed(periodEnd: Date, now = new Date()) {
  const todayInIndia = new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  if (dateKey(periodEnd) >= todayInIndia) {
    throw new HttpError(422, 'The payroll period must be complete before preview or payout. Select a period ending before today.');
  }
}
