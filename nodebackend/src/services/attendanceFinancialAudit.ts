import { resolveAttendanceSettlement, type AttendanceSettlementInput } from './attendanceSettlementService';

export type AttendanceFinancialAuditInput = AttendanceSettlementInput & {
  paymentId: string;
  attendanceId: string | null;
  associateId: string | null;
  attendanceDate: Date | string | null;
  attendanceStatus: string | null;
  paymentStatus: string;
  paymentAmount: number | string | { toString(): string };
  linkage: 'direct_attendance_id' | 'ledger_metadata' | 'attendance_payment_without_link' | 'orphan_wallet_credit';
  salaryEvidence: 'stored_payment_snapshot' | 'historical_job_salary_snapshot' | 'current_mutable_values' | 'none';
  salaryEvidenceReference?: string | null;
  associateWalletCredits: Array<{ id: string; amount: number | string | { toString(): string }; status: string }>;
  employerWalletDebits: Array<{ id: string; amount: number | string | { toString(): string }; status: string }>;
};

export type AttendanceFinancialAuditRow = {
  associate_id: string | null;
  attendance_date: string | null;
  salary_type: string;
  attendance_status: string | null;
  payment_status: string;
  payment_record_amount: number;
  amount_credited: number;
  expected_amount: number | null;
  difference: number | null;
  review_status: 'matched' | 'discrepancy' | 'manual_review';
  linkage: AttendanceFinancialAuditInput['linkage'];
  salary_evidence: AttendanceFinancialAuditInput['salaryEvidence'];
  salary_evidence_reference: string | null;
  reason: string;
  proposed_adjustment: number | null;
  related_transaction_references: {
    payment_id: string;
    attendance_id: string | null;
    associate_wallet_transaction_ids: string[];
    employer_wallet_transaction_ids: string[];
  };
};

const round = (value: number) => Math.round(value * 100) / 100;
const dateOnly = (value: Date | string | null) => value == null ? null : new Date(value).toISOString().slice(0, 10);

export function buildAttendanceFinancialAuditRow(input: AttendanceFinancialAuditInput): AttendanceFinancialAuditRow {
  const amountCredited = round(input.associateWalletCredits
    .filter(entry => ['processing', 'completed'].includes(entry.status.toLowerCase()))
    .reduce((total, entry) => total + Number(entry.amount), 0));

  let expectedAmount: number | null = null;
  let reason: string;

  if (!input.attendanceId || !input.attendanceDate) {
    reason = 'The payment is missing its attendance evidence and requires manual review.';
  } else if (!['approved', 'verified'].includes(String(input.attendanceStatus ?? '').toLowerCase())) {
    expectedAmount = 0;
    reason = `Attendance status "${input.attendanceStatus ?? 'missing'}" is not eligible for an attendance wallet credit.`;
  } else {
    try {
      const decision = resolveAttendanceSettlement(input);
      if (decision.workflow === 'payroll') {
        // The current contract is payroll-only, but older source allowed generic
        // attendance settlement. Without a deployment-effective policy version,
        // an automatic historical reversal would be unreliable.
        reason = `${decision.reason} Historical policy applicability must be confirmed before proposing an adjustment.`;
      } else if (decision.workflow === 'attendance') {
        if (!['stored_payment_snapshot', 'historical_job_salary_snapshot'].includes(input.salaryEvidence)) {
          reason = 'No immutable salary/rate snapshot applicable on the attendance date is available. Current mutable job or Associate rates were not used.';
        } else {
          expectedAmount = decision.amount;
          reason = `${decision.reason} Expected value uses ${input.salaryEvidence.replaceAll('_', ' ')}.`;
        }
      } else {
        reason = decision.reason;
      }
    } catch (error) {
      reason = error instanceof Error ? error.message : 'The expected attendance amount could not be calculated.';
    }
  }

  const difference = expectedAmount == null ? null : round(amountCredited - expectedAmount);
  const reviewStatus = difference == null ? 'manual_review' : difference === 0 ? 'matched' : 'discrepancy';

  return {
    associate_id: input.associateId,
    attendance_date: dateOnly(input.attendanceDate),
    salary_type: String(input.paymentType ?? '').trim() || 'Missing',
    attendance_status: input.attendanceStatus,
    payment_status: input.paymentStatus,
    payment_record_amount: round(Number(input.paymentAmount)),
    amount_credited: amountCredited,
    expected_amount: expectedAmount,
    difference,
    review_status: reviewStatus,
    linkage: input.linkage,
    salary_evidence: input.salaryEvidence,
    salary_evidence_reference: input.salaryEvidenceReference ?? null,
    reason,
    // This is a proposal only. It is deliberately not posted to either wallet.
    proposed_adjustment: difference == null || difference === 0 ? null : round(-difference),
    related_transaction_references: {
      payment_id: input.paymentId,
      attendance_id: input.attendanceId,
      associate_wallet_transaction_ids: input.associateWalletCredits.map(entry => entry.id),
      employer_wallet_transaction_ids: input.employerWalletDebits.map(entry => entry.id),
    },
  };
}
