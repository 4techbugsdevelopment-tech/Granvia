import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { prisma } from '../src/prisma';
import { buildAttendanceFinancialAuditRow } from '../src/services/attendanceFinancialAudit';

type Format = 'json' | 'csv';

const arg = (name: string) => process.argv.slice(2).find(value => value.startsWith(`${name}=`))?.slice(name.length + 1);
const format = (arg('--format') ?? 'json').toLowerCase() as Format;
const summaryOnly = process.argv.slice(2).includes('--summary-only');
if (!['json', 'csv'].includes(format)) throw new Error('Use --format=json or --format=csv.');

const parseBoundary = (name: '--from' | '--to', endOfDay = false) => {
  const value = arg(name);
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${name} must use YYYY-MM-DD.`);
  return new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
};

const from = parseBoundary('--from');
const to = parseBoundary('--to', true);
if (from && to && from > to) throw new Error('--from must not be after --to.');

const csvCell = (value: unknown) => {
  const text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  return `"${text.replaceAll('"', '""')}"`;
};

async function main() {
  const legacyAttendanceCredits = await prisma.associateWalletTransaction.findMany({
    where: {
      transactionType: 'credit',
      purpose: { contains: 'attendance settlement' },
      ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    },
    select: { id: true, referenceId: true, referenceType: true, amount: true, status: true, purpose: true, createdAt: true, wallet: { select: { guardUserId: true } } },
  });
  const ledgerPaymentIds = legacyAttendanceCredits
    .filter(entry => entry.referenceType === 'payment' && entry.referenceId)
    .map(entry => entry.referenceId!);
  const payments = await prisma.payment.findMany({
    where: {
      OR: [
        { attendanceId: { not: null } },
        { paymentMethod: 'wallet_attendance' },
        ...(ledgerPaymentIds.length ? [{ id: { in: ledgerPaymentIds } }] : []),
      ],
      ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    },
    select: {
      id: true, guardUserId: true, jobId: true, attendanceId: true, amount: true, paymentMethod: true, paymentStatus: true, paymentDate: true, createdAt: true,
      job: { select: { paymentType: true } },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });

  const paymentIds = payments.map(payment => payment.id);
  const associateIds = payments.map(payment => payment.guardUserId).filter((value): value is string => Boolean(value));
  const [linkedAssociateCredits, employerDebits] = await Promise.all([
    paymentIds.length ? prisma.associateWalletTransaction.findMany({
      where: { transactionType: 'credit', referenceType: 'payment', referenceId: { in: paymentIds } },
      select: { id: true, referenceId: true, referenceType: true, amount: true, status: true, purpose: true, createdAt: true, wallet: { select: { guardUserId: true } } },
    }) : [],
    paymentIds.length ? prisma.walletTransaction.findMany({
      where: { referenceType: 'payment', referenceId: { in: paymentIds }, transactionType: 'debit' },
      select: { id: true, referenceId: true, amount: true, status: true, metadata: true },
    }) : [],
  ]);
  const creditsById = new Map([...legacyAttendanceCredits, ...linkedAssociateCredits].map(entry => [entry.id, entry]));
  const associateCredits = [...creditsById.values()];

  const metadataAttendanceId = new Map<string, string>();
  for (const debit of employerDebits) {
    try {
      const metadata = JSON.parse(debit.metadata ?? '{}');
      if (typeof metadata.attendance_id === 'string') metadataAttendanceId.set(debit.referenceId ?? '', metadata.attendance_id);
    } catch { /* malformed legacy metadata is reported through missing linkage */ }
  }
  const resolvedAttendanceId = (payment: typeof payments[number]) => payment.attendanceId ?? metadataAttendanceId.get(payment.id) ?? null;
  const attendanceIds = [...new Set(payments.map(resolvedAttendanceId).filter((value): value is string => Boolean(value)))];
  const jobIds = [...new Set(payments.map(payment => payment.jobId).filter((value): value is string => Boolean(value)))];
  const [attendance, salaryAudits] = await Promise.all([
    attendanceIds.length ? prisma.attendanceRecord.findMany({
      where: { id: { in: attendanceIds } },
      select: { id: true, attendanceDate: true, status: true, totalHours: true },
    }) : [],
    jobIds.length ? prisma.jobSalaryAuditEvent.findMany({
      where: { jobId: { in: jobIds }, action: 'salary_structure_saved' },
      select: { id: true, jobId: true, snapshot: true, createdAt: true },
      orderBy: [{ jobId: 'asc' }, { createdAt: 'asc' }],
    }) : [],
  ]);

  const attendanceById = new Map(attendance.map(record => [record.id, record]));
  const rows = payments.map(payment => {
    const attendanceId = resolvedAttendanceId(payment);
    const record = attendanceId ? attendanceById.get(attendanceId) : undefined;
    const attendanceEnd = record ? new Date(`${record.attendanceDate.toISOString().slice(0, 10)}T23:59:59.999Z`) : null;
    const historical = payment.jobId && attendanceEnd
      ? salaryAudits.filter(event => event.jobId === payment.jobId && event.createdAt <= attendanceEnd).at(-1)
      : undefined;
    let snapshot: Record<string, unknown> | null = null;
    try { snapshot = historical ? JSON.parse(historical.snapshot) : null; } catch { snapshot = null; }
    const snapshotFrequency = typeof snapshot?.payment_frequency === 'string' ? snapshot.payment_frequency : null;
    const snapshotNet = snapshot?.net_per_period ?? snapshot?.net_monthly ?? null;
    const hasApplicableDailySnapshot = snapshotFrequency?.toLowerCase() === 'daily' && Number(snapshotNet) > 0;
    return buildAttendanceFinancialAuditRow({
      paymentId: payment.id,
      attendanceId,
      associateId: payment.guardUserId,
      attendanceDate: record?.attendanceDate ?? null,
      attendanceStatus: record?.status ?? null,
      paymentStatus: payment.paymentStatus,
      paymentAmount: payment.amount,
      paymentType: payment.job?.paymentType,
      totalHours: record?.totalHours,
      jobAmount: null,
      structuredNetAmount: hasApplicableDailySnapshot ? snapshotNet as string | number : null,
      dailyRate: null,
      hourlyRate: null,
      linkage: payment.attendanceId ? 'direct_attendance_id' : attendanceId ? 'ledger_metadata' : 'attendance_payment_without_link',
      salaryEvidence: hasApplicableDailySnapshot ? 'historical_job_salary_snapshot' : 'none',
      salaryEvidenceReference: hasApplicableDailySnapshot ? historical?.id : null,
      associateWalletCredits: associateCredits.filter(entry => entry.referenceId === payment.id),
      employerWalletDebits: employerDebits.filter(entry => entry.referenceId === payment.id),
    });
  });

  const knownCreditIds = new Set(rows.flatMap(row => row.related_transaction_references.associate_wallet_transaction_ids));
  for (const credit of associateCredits.filter(entry => !knownCreditIds.has(entry.id))) {
    rows.push(buildAttendanceFinancialAuditRow({
      paymentId: `missing:${credit.referenceId ?? credit.id}`,
      attendanceId: null,
      associateId: credit.wallet.guardUserId,
      attendanceDate: null,
      attendanceStatus: null,
      paymentStatus: credit.status,
      paymentAmount: credit.amount,
      paymentType: null,
      totalHours: null,
      jobAmount: null,
      linkage: 'orphan_wallet_credit',
      salaryEvidence: 'none',
      associateWalletCredits: [credit],
      employerWalletDebits: [],
    }));
  }

  const report = {
    generated_at: new Date().toISOString(),
    mode: 'read_only',
    historical_mutations_performed: false,
    filters: { from: from?.toISOString() ?? null, to: to?.toISOString() ?? null },
    summary: {
      attendance_payments_reviewed: rows.length,
      matched: rows.filter(row => row.review_status === 'matched').length,
      discrepancies: rows.filter(row => row.review_status === 'discrepancy').length,
      manual_review: rows.filter(row => row.review_status === 'manual_review').length,
      proposed_adjustment_total: Math.round(rows.reduce((sum, row) => sum + (row.proposed_adjustment ?? 0), 0) * 100) / 100,
      linkage_counts: Object.fromEntries([...new Set(rows.map(row => row.linkage))].map(linkage => [linkage, rows.filter(row => row.linkage === linkage).length])),
      salary_evidence_counts: Object.fromEntries([...new Set(rows.map(row => row.salary_evidence))].map(evidence => [evidence, rows.filter(row => row.salary_evidence === evidence).length])),
      salary_type_counts: Object.fromEntries([...new Set(rows.map(row => row.salary_type))].map(type => [type, rows.filter(row => row.salary_type === type).length])),
      legacy_credit_reference_type_counts: Object.fromEntries([...new Set(legacyAttendanceCredits.map(entry => entry.referenceType ?? 'missing'))].map(type => [type, legacyAttendanceCredits.filter(entry => (entry.referenceType ?? 'missing') === type).length])),
      legacy_credits_with_reference_id: legacyAttendanceCredits.filter(entry => Boolean(entry.referenceId)).length,
    },
    rows,
  };

  const output = format === 'json'
    ? `${JSON.stringify(report, null, 2)}\n`
    : [
      Object.keys(rows[0] ?? {
        associate_id: '', attendance_date: '', salary_type: '', attendance_status: '', payment_status: '', payment_record_amount: '', amount_credited: '', expected_amount: '', difference: '', review_status: '', reason: '', proposed_adjustment: '', related_transaction_references: '',
      }).map(csvCell).join(','),
      ...rows.map(row => Object.values(row).map(csvCell).join(',')),
    ].join('\n') + '\n';

  const outputPath = arg('--output');
  if (summaryOnly) {
    process.stdout.write(`${JSON.stringify({ ...report.summary, mode: 'read_only', historical_mutations_performed: false }, null, 2)}\n`);
  } else if (outputPath) {
    const absolute = resolve(outputPath);
    writeFileSync(absolute, output, 'utf8');
    process.stdout.write(`${JSON.stringify({ ...report.summary, output: absolute, mode: 'read_only' }, null, 2)}\n`);
  } else {
    process.stdout.write(output);
  }
}

main()
  .catch(error => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
