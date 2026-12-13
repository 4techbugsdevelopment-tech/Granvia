import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Request, Response } from 'express';
import { HttpError } from '../src/utils/http';
import {
  attendancePayableAmount,
  classifyAttendancePaymentType,
  resolveAttendanceSettlement,
} from '../src/services/attendanceSettlementService';
import { buildAttendanceFinancialAuditRow } from '../src/services/attendanceFinancialAudit';
import { updateStatus } from '../src/controllers/attendanceController';
import { prisma } from '../src/prisma';

function mock(t: { after: (fn: () => void) => void }, object: any, key: string, implementation: any) {
  const previous = object[key];
  object[key] = implementation;
  t.after(() => { object[key] = previous; });
}

function responseCapture() {
  let body: any;
  const response = { json(value: any) { body = value; return response; } } as unknown as Response;
  return { response, result: () => body };
}

test('Monthly and Weekly attendance are deferred without inventing a daily divisor', () => {
  for (const paymentType of ['Monthly', 'Weekly']) {
    const decision = resolveAttendanceSettlement({ paymentType, totalHours: 8, jobAmount: 30_000 });
    assert.equal(decision.workflow, 'payroll');
    assert.equal(decision.amount, null);
    assert.throws(
      () => attendancePayableAmount({ paymentType, totalHours: 8, jobAmount: 30_000, dailyRate: 1_000 }),
      error => error instanceof HttpError && error.status === 422 && /full-(month|week) payroll/i.test(error.message),
    );
  }
});

test('Daily structured, Associate-rate and legacy job-rate settlements remain explicit', () => {
  assert.equal(attendancePayableAmount({ paymentType: 'Daily', totalHours: 8, jobAmount: 1_100, structuredNetAmount: 975, dailyRate: 1_000 }), 975);
  assert.equal(attendancePayableAmount({ paymentType: 'Daily', totalHours: 8, jobAmount: 1_100, dailyRate: 1_000 }), 1_000);
  assert.equal(attendancePayableAmount({ paymentType: 'Daily', totalHours: 8, jobAmount: 1_100 }), 1_100);
});

test('Hourly settlement uses actual approved hours for partial time and overtime', () => {
  assert.equal(attendancePayableAmount({ paymentType: 'Hourly', totalHours: 4, jobAmount: 125, hourlyRate: 120 }), 480);
  assert.equal(attendancePayableAmount({ paymentType: 'Hourly', totalHours: 10.5, jobAmount: 125, hourlyRate: 120 }), 1_260);
  assert.throws(
    () => attendancePayableAmount({ paymentType: 'Hourly', totalHours: 0, jobAmount: 125 }),
    error => error instanceof HttpError && /positive recorded attendance hours/i.test(error.message),
  );
});

test('Missing, Contract and Shift-based policies fail closed', () => {
  for (const paymentType of [null, 'Contract', 'Shift-based']) {
    assert.equal(classifyAttendancePaymentType(paymentType), 'unsupported');
    assert.throws(
      () => attendancePayableAmount({ paymentType, totalHours: 8, jobAmount: 30_000 }),
      error => error instanceof HttpError && error.status === 422 && /no approved attendance settlement policy/i.test(error.message),
    );
  }
});

test('historical audit flags a Monthly attendance wallet credit and proposes no mutation', () => {
  const row = buildAttendanceFinancialAuditRow({
    paymentId: 'payment-1', attendanceId: 'attendance-1', associateId: 'associate-1',
    attendanceDate: '2026-12-01', attendanceStatus: 'approved', paymentStatus: 'completed', paymentAmount: 30_000,
    paymentType: 'Monthly', totalHours: 8, jobAmount: 30_000,
    linkage: 'direct_attendance_id', salaryEvidence: 'none',
    associateWalletCredits: [{ id: 'associate-ledger-1', amount: 30_000, status: 'completed' }],
    employerWalletDebits: [{ id: 'employer-ledger-1', amount: 30_000, status: 'completed' }],
  });
  assert.equal(row.expected_amount, null);
  assert.equal(row.amount_credited, 30_000);
  assert.equal(row.difference, null);
  assert.equal(row.proposed_adjustment, null);
  assert.equal(row.review_status, 'manual_review');
  assert.deepEqual(row.related_transaction_references.associate_wallet_transaction_ids, ['associate-ledger-1']);
});

test('historical audit uses wallet ledger evidence and matches supported attendance earnings', () => {
  const row = buildAttendanceFinancialAuditRow({
    paymentId: 'payment-2', attendanceId: 'attendance-2', associateId: 'associate-2',
    attendanceDate: new Date('2026-12-02T00:00:00.000Z'), attendanceStatus: 'verified', paymentStatus: 'processing', paymentAmount: 480,
    paymentType: 'Hourly', totalHours: 4, jobAmount: 125, hourlyRate: 120,
    linkage: 'direct_attendance_id', salaryEvidence: 'stored_payment_snapshot', salaryEvidenceReference: 'snapshot-2',
    associateWalletCredits: [{ id: 'associate-ledger-2', amount: 480, status: 'processing' }],
    employerWalletDebits: [{ id: 'employer-ledger-2', amount: 480, status: 'completed' }],
  });
  assert.equal(row.amount_credited, 480);
  assert.equal(row.expected_amount, 480);
  assert.equal(row.difference, 0);
  assert.equal(row.proposed_adjustment, null);
  assert.equal(row.review_status, 'matched');
});

test('pending attendance and unsupported historical types require safe review', () => {
  const pending = buildAttendanceFinancialAuditRow({
    paymentId: 'payment-3', attendanceId: 'attendance-3', associateId: 'associate-3',
    attendanceDate: '2026-12-03', attendanceStatus: 'pending_verification', paymentStatus: 'processing', paymentAmount: 900,
    paymentType: 'Daily', totalHours: 8, jobAmount: 900,
    linkage: 'direct_attendance_id', salaryEvidence: 'none',
    associateWalletCredits: [{ id: 'associate-ledger-3', amount: 900, status: 'processing' }], employerWalletDebits: [],
  });
  assert.equal(pending.expected_amount, 0);
  assert.equal(pending.difference, 900);

  const unsupported = buildAttendanceFinancialAuditRow({
    paymentId: 'payment-4', attendanceId: 'attendance-4', associateId: 'associate-4',
    attendanceDate: '2026-12-04', attendanceStatus: 'approved', paymentStatus: 'completed', paymentAmount: 900,
    paymentType: 'Shift-based', totalHours: 8, jobAmount: 900,
    linkage: 'direct_attendance_id', salaryEvidence: 'none',
    associateWalletCredits: [{ id: 'associate-ledger-4', amount: 900, status: 'completed' }], employerWalletDebits: [],
  });
  assert.equal(unsupported.expected_amount, null);
  assert.equal(unsupported.review_status, 'manual_review');
  assert.equal(unsupported.proposed_adjustment, null);
});

test('current mutable Daily values cannot create a historical adjustment proposal', () => {
  const row = buildAttendanceFinancialAuditRow({
    paymentId: 'payment-current-rate', attendanceId: 'attendance-current-rate', associateId: 'associate-current-rate',
    attendanceDate: '2026-10-01', attendanceStatus: 'approved', paymentStatus: 'completed', paymentAmount: 900,
    paymentType: 'Daily', totalHours: 8, jobAmount: 900, dailyRate: 900,
    linkage: 'direct_attendance_id', salaryEvidence: 'current_mutable_values',
    associateWalletCredits: [{ id: 'credit-current-rate', amount: 900, status: 'completed' }], employerWalletDebits: [],
  });
  assert.equal(row.expected_amount, null);
  assert.equal(row.review_status, 'manual_review');
  assert.equal(row.proposed_adjustment, null);
});

test('historical Daily salary snapshot can provide an authoritative expected amount', () => {
  const row = buildAttendanceFinancialAuditRow({
    paymentId: 'payment-snapshot', attendanceId: 'attendance-snapshot', associateId: 'associate-snapshot',
    attendanceDate: '2026-10-01', attendanceStatus: 'approved', paymentStatus: 'completed', paymentAmount: 875,
    paymentType: 'Daily', totalHours: 8, jobAmount: null, structuredNetAmount: 875,
    linkage: 'ledger_metadata', salaryEvidence: 'historical_job_salary_snapshot', salaryEvidenceReference: 'salary-audit-1',
    associateWalletCredits: [{ id: 'credit-snapshot', amount: 875, status: 'completed' }], employerWalletDebits: [],
  });
  assert.equal(row.expected_amount, 875);
  assert.equal(row.difference, 0);
  assert.equal(row.review_status, 'matched');
  assert.equal(row.salary_evidence_reference, 'salary-audit-1');
});

test('an approval retry is idempotent and creates no second financial record', async t => {
  let transactionCalls = 0;
  const approved = {
    id: 'attendance-approved', guardUserId: 'associate-1', employerUserId: 'employer-1', jobId: 'job-1',
    attendanceDate: new Date('2026-12-05T00:00:00.000Z'), inTime: new Date('2026-12-05T03:30:00.000Z'),
    outTime: new Date('2026-12-05T11:30:00.000Z'), totalHours: 8, status: 'approved', employerRemarks: null,
    job: { id: 'job-1', title: 'Monthly Associate', salaryAmount: 30_000, paymentType: 'Monthly', salaryStructure: { netMonthly: 27_500, deductionsMonthly: 2_500 } },
  };
  mock(t, prisma, '$transaction', async (callback: any) => {
    transactionCalls += 1;
    return callback({ attendanceRecord: { findUnique: async () => approved } });
  });
  const { response, result } = responseCapture();
  await updateStatus({
    user: { id: 'employer-1' }, params: { record: approved.id }, body: { status: 'approved' },
    headers: {}, get: () => undefined, ip: '127.0.0.1',
  } as unknown as Request, response);
  assert.equal(transactionCalls, 1);
  assert.equal(result().id, approved.id);
  assert.equal(result().status, 'approved');
});
