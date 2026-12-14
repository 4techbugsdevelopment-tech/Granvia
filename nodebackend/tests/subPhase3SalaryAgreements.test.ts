import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { guardConfirm, update as employerConfirm } from '../src/controllers/agreementController';
import { prisma } from '../src/prisma';
import { APPROVED_EMPLOYMENT_TEXT_VERSION, generateEmploymentAgreementPdf } from '../src/services/employmentAgreementPdfService';
import { saveJobSalaryStructure } from '../src/services/salaryStructureService';
import { HttpError } from '../src/utils/http';

function replaceForTest(t: { after: (callback: () => void) => void }, object: any, key: string, value: any) {
  const previous = object[key];
  object[key] = value;
  t.after(() => { object[key] = previous; });
}

const component = (amount = '15000') => ({
  code: 'BASIC_SALARY', name: 'Basic Salary', category: 'earning', calculation_type: 'fixed',
  fixed_amount: amount, percentage: null, percentage_basis: null, enabled: true,
  classification: 'mandatory', statutory_code: null, applicability_min_gross: null,
  applicability_max_gross: null, monthly_cap: null, is_custom: false, sort_order: 10,
});

function salaryTx(latest: any, referenced = false) {
  const calls: any[] = [];
  const tx = {
    salaryStatutoryRule: { findMany: async () => [] },
    employerLwfSetting: { findUnique: async () => null },
    lwfMasterSetting: { findUnique: async () => null },
    jobPost: { findUnique: async () => ({ id: 'job-1', startDate: null, site: null, company: null, guardType: null, category: null }) },
    jobSalaryStructure: { upsert: async ({ create }: any) => ({ id: 'structure-1', ...create }) },
    jobSalaryComponent: { deleteMany: async () => ({}), createMany: async () => ({ count: 1 }) },
    jobSalaryRevision: {
      findFirst: async () => latest,
      update: async ({ where, data }: any) => { calls.push({ type: 'update', where, data }); return { ...latest, ...data }; },
      create: async ({ data }: any) => { calls.push({ type: 'create', data }); return { id: 'revision-2', ...data }; },
    },
    jobApplication: { count: async () => referenced ? 1 : 0 },
    agreement: { count: async () => 0 },
    jobSalaryAuditEvent: { create: async ({ data }: any) => { calls.push({ type: 'audit', data }); } },
  } as unknown as Prisma.TransactionClient;
  return { tx, calls };
}

test('a referenced same-date salary revision is immutable', async () => {
  const latest = { id: 'revision-1', version: 1, effectiveFrom: new Date('2026-12-01T00:00:00.000Z'), effectiveUntil: null, changeReason: 'Initial' };
  const { tx } = salaryTx(latest, true);
  await assert.rejects(
    saveJobSalaryStructure(tx, 'job-1', 'employer-1', 'actor-1', { components: [component('16000')], effective_from: new Date('2026-12-01T00:00:00.000Z') }),
    error => error instanceof HttpError && error.status === 422 && /already assigned to employment records/i.test(error.message),
  );
});

test('a later effective date closes the prior salary revision and creates version 2', async () => {
  const latest = { id: 'revision-1', version: 1, effectiveFrom: new Date('2026-12-01T00:00:00.000Z'), effectiveUntil: null, changeReason: 'Initial' };
  const { tx, calls } = salaryTx(latest);
  const result = await saveJobSalaryStructure(tx, 'job-1', 'employer-1', 'actor-1', {
    components: [component('17000')], effective_from: new Date('2027-01-01T00:00:00.000Z'), change_reason: 'Approved annual revision',
  });
  assert.equal(result.salary_revision_version, 2);
  assert.equal(calls.find(call => call.type === 'update')?.data.effectiveUntil.toISOString(), '2026-12-31T00:00:00.000Z');
  assert.equal(calls.find(call => call.type === 'create')?.data.changeReason, 'Approved annual revision');
});

test('agreement PDF is generated from the approved legal source with Annexure A', async () => {
  assert.match(APPROVED_EMPLOYMENT_TEXT_VERSION, /BAF54B686594371E7D41D74FFA4186AF4298E3DD1D84D815C0E05BE6BCB3580C/);
  const pdf = await generateEmploymentAgreementPdf({
    agreement_number: 'AGR-2026-TEST0001', version: 1, generated_at: '2026-12-13T08:00:00.000Z',
    company: { name: 'Example Security Private Limited', address: 'New Delhi' },
    employer: { name: 'Authorised Employer', designation: 'Director' },
    associate: { name: 'Example Associate', employee_id: 'GREMP-0001', address: 'Delhi' },
    job: { title: 'Security Associate', designation: 'Security Guard', employment_type: 'Full time', hiring_date: '2026-12-12T00:00:00.000Z', commencement_date: '2026-12-15T00:00:00.000Z', duty_hours: '8', shift_type: 'Day' },
    site: { name: 'Example Site', address: 'New Delhi' },
    salary: { payment_frequency: 'Monthly', gross_monthly: '15000.00', deductions_monthly: '1800.00', net_monthly: '13200.00', employer_contributions_monthly: '1950.00', employer_cost_monthly: '16950.00', annual_ctc: '203400.00', salary_revision_version: 1, effective_from: '2026-12-15T00:00:00.000Z', calculation_version: 'salary-v1', components: [{ code: 'BASIC_SALARY', name: 'Basic Salary', category: 'earning', calculation_type: 'fixed', monthly_amount: '15000.00', enabled: true }] },
    legal_text_version: APPROVED_EMPLOYMENT_TEXT_VERSION,
  });
  assert.equal(pdf.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(pdf.length > 20_000);
});

test('Sub-Phase 3 migration is additive and defines revision, snapshot and agreement audit storage', () => {
  const migration = fs.readFileSync(path.resolve(__dirname, '../prisma/migrations/20261213100000_sub_phase_3_salary_agreements/migration.sql'), 'utf8');
  assert.match(migration, /CREATE TABLE \[dbo\]\.\[job_salary_revisions\]/i);
  assert.match(migration, /\[salary_snapshot\]/i);
  assert.match(migration, /CREATE TABLE \[dbo\]\.\[agreement_audit_events\]/i);
  assert.doesNotMatch(migration, /DROP\s+TABLE|TRUNCATE\s+TABLE/i);
});

test('Employer agreement confirmation rejects a foreign agreement before mutation', async t => {
  replaceForTest(t, prisma.agreement, 'findUnique', async () => ({ id: 'agreement-1', employerUserId: 'employer-2', guardConfirmationStatus: 'pending', status: 'pending' }));
  await assert.rejects(
    employerConfirm({ user: { id: 'employer-1' }, params: { agreement: 'agreement-1' }, body: { employer_confirmation_status: 'confirmed' } } as unknown as Request, {} as Response),
    error => error instanceof HttpError && error.status === 403,
  );
});

test('Associate agreement confirmation rejects another Associate agreement before mutation', async t => {
  replaceForTest(t, prisma.agreement, 'findUnique', async () => ({ id: 'agreement-1', guardUserId: 'guard-2', employerConfirmationStatus: 'pending', status: 'pending' }));
  await assert.rejects(
    guardConfirm({ user: { id: 'guard-1' }, params: { agreement: 'agreement-1' }, body: { confirmation: true } } as unknown as Request, {} as Response),
    error => error instanceof HttpError && error.status === 403,
  );
});
