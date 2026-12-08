import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Request, Response } from 'express';
import { prisma } from '../src/prisma';
import { hiring, hiringOptions } from '../src/controllers/adminReportController';

const ids = {
  employer: '10000000-0000-4000-8000-000000000001',
  company: '10000000-0000-4000-8000-000000000002',
  site: '10000000-0000-4000-8000-000000000003',
  job: '10000000-0000-4000-8000-000000000004',
  exactApplication: '10000000-0000-4000-8000-000000000005',
  legacyApplication: '10000000-0000-4000-8000-000000000006',
  pendingApplication: '10000000-0000-4000-8000-000000000007',
  exactGuard: '10000000-0000-4000-8000-000000000008',
  legacyGuard: '10000000-0000-4000-8000-000000000009',
  pendingGuard: '10000000-0000-4000-8000-000000000010',
};

function mock(t: { after: (fn: () => void) => void }, object: object, method: string, replacement: (...args: any[]) => any) {
  const target = object as Record<string, unknown>;
  const previous = target[method];
  target[method] = replacement;
  t.after(() => { target[method] = previous; });
}

function response() {
  return {
    body: null as any,
    json(body: unknown) { this.body = body; return this; },
  } as unknown as Response & { body: any };
}

function installFixtures(t: any) {
  const job = { id: ids.job, title: 'Security Officer', employerUserId: ids.employer, companyId: ids.company, siteId: ids.site };
  const base = {
    jobId: ids.job,
    employerUserId: ids.employer,
    companyId: ids.company,
    siteId: ids.site,
    appliedAt: new Date('2026-11-20T05:00:00.000Z'),
    reviewedAt: null,
    createdAt: new Date('2026-11-20T05:00:00.000Z'),
    job,
  };
  mock(t, prisma.jobApplication, 'findMany', async () => [
    { ...base, id: ids.exactApplication, guardUserId: ids.exactGuard, status: 'completed', updatedAt: new Date('2026-12-05T05:00:00.000Z') },
    { ...base, id: ids.legacyApplication, guardUserId: ids.legacyGuard, status: 'hired', reviewedAt: new Date('2026-12-02T05:00:00.000Z'), updatedAt: new Date('2026-12-02T05:00:00.000Z') },
    { ...base, id: ids.pendingApplication, guardUserId: ids.pendingGuard, status: 'pending', updatedAt: new Date('2026-12-03T05:00:00.000Z') },
  ]);
  mock(t, prisma.applicationStatusLog, 'findMany', async () => [
    { applicationId: ids.exactApplication, createdAt: new Date('2026-12-01T05:00:00.000Z') },
  ]);
  mock(t, prisma.user, 'findMany', async ({ where }: any) => {
    const requested = new Set(where.id.in);
    return [
      { id: ids.employer, fullName: 'Employer One', email: 'employer@example.test' },
      { id: ids.exactGuard, fullName: 'Exact Associate', email: 'exact@example.test' },
      { id: ids.legacyGuard, fullName: 'Legacy Associate', email: 'legacy@example.test' },
    ].filter(row => requested.has(row.id));
  });
  mock(t, prisma.employerCompany, 'findMany', async () => [{ id: ids.company, companyName: 'Company One' }]);
  mock(t, prisma.companySite, 'findMany', async () => [{ id: ids.site, siteName: 'Site One' }]);
  mock(t, prisma.guardProfile, 'findMany', async () => []);
}

test('hiring observation includes historical hires and clearly separates inferred legacy dates', async t => {
  installFixtures(t);
  const req = { query: {} } as unknown as Request;
  const res = response();
  await hiring(req, res);

  assert.equal(res.body.summary.total_hirings, 2);
  assert.equal(res.body.summary.recorded_hire_dates, 1);
  assert.equal(res.body.summary.inferred_hire_dates, 1);
  assert.deepEqual(res.body.status_counts, { hired: 1, completed: 1 });
  assert.equal(res.body.breakdown[0].hiring_count, 2);
  assert.equal(res.body.breakdown[0].associates, 2);
  assert.deepEqual(res.body.hires.map((row: any) => [row.associate, row.hire_date_source]), [
    ['Legacy Associate', 'inferred'],
    ['Exact Associate', 'recorded'],
  ]);
  assert.equal(res.body.warnings[0].code, 'inferred_hire_dates');
});

test('hiring observation applies inclusive IST dates and status filters to hire events', async t => {
  installFixtures(t);
  const req = { query: { date_from: '2026-12-01', date_to: '2026-12-01', status: 'completed' } } as unknown as Request;
  const res = response();
  await hiring(req, res);

  assert.equal(res.body.summary.total_hirings, 1);
  assert.equal(res.body.hires[0].application_id, ids.exactApplication);
  assert.equal(res.body.hires[0].hired_at.toISOString(), '2026-12-01T05:00:00.000Z');
});

test('hiring options retain inactive ownership records for historical observation', async t => {
  mock(t, prisma.user, 'findMany', async () => [{ id: ids.employer, fullName: 'Employer One', email: 'employer@example.test', accountStatus: 'inactive' }]);
  mock(t, prisma.employerCompany, 'findMany', async () => [{ id: ids.company, employerUserId: ids.employer, companyName: 'Company One', accountStatus: 'inactive' }]);
  mock(t, prisma.companySite, 'findMany', async () => [{ id: ids.site, companyId: ids.company, siteName: 'Site One', status: 'inactive' }]);
  const res = response();
  await hiringOptions({} as Request, res);
  assert.equal(res.body.employers[0].status, 'inactive');
  assert.equal(res.body.companies[0].employer_id, ids.employer);
  assert.equal(res.body.sites[0].company_id, ids.company);
});
