import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import { Prisma } from '@prisma/client';
import express, { type Request, type Response } from 'express';
import { prisma } from '../src/prisma';
import employerRoutes from '../src/routes/employerRoutes';
import adminCompanyRoutes from '../src/routes/adminCompanyRoutes';
import guardRoutes from '../src/routes/guardRoutes';
import fileRoutes from '../src/routes/fileRoutes';
import { errorHandler } from '../src/middleware/error';
import { HttpError } from '../src/utils/http';
import { urlFor } from '../src/utils/fileStorage';
import { hasValidCoordinates, validCoordinate } from '../src/utils/coordinates';
import { assertCustomPeriodAligned, assertPayrollPeriodClosed, payrollPeriodFrequency } from '../src/services/paymentFrequency';
import { classifyAttendancePaymentType, resolveAttendanceSettlement } from '../src/services/attendanceSettlementService';
import { canAssociateRespondToInterview, canEmployerTransitionInterview, normalizeInterviewStatus } from '../src/services/interviewWorkflow';
import * as discoveryController from '../src/controllers/associateDiscoveryController';
import * as associateProfileController from '../src/controllers/associateProfileController';
import * as guardDocumentController from '../src/controllers/guardDocumentController';
import * as interviewController from '../src/controllers/interviewRequestController';
import * as adminCompanyController from '../src/controllers/adminCompanyController';
import * as adminGuardController from '../src/controllers/adminGuardController';

const IDS = {
  employer: '10000000-0000-4000-8000-000000000001',
  otherEmployer: '10000000-0000-4000-8000-000000000002',
  company: '20000000-0000-4000-8000-000000000001',
  site: '30000000-0000-4000-8000-000000000001',
  job1: '40000000-0000-4000-8000-000000000001',
  job2: '40000000-0000-4000-8000-000000000002',
  guard1: '50000000-0000-4000-8000-000000000001',
  guard2: '50000000-0000-4000-8000-000000000002',
  guardZeroCoords: '50000000-0000-4000-8000-000000000003',
  interview1: '60000000-0000-4000-8000-000000000001',
  interview2: '60000000-0000-4000-8000-000000000002',
  staffUser: '70000000-0000-4000-8000-000000000001',
  staffMember: '70000000-0000-4000-8000-000000000002',
  ownerAdmin: '80000000-0000-4000-8000-000000000001',
};

function mock(t: { after: (fn: () => void) => void }, object: any, method: string, implementation: any) {
  const previous = object[method];
  object[method] = implementation;
  t.after(() => { object[method] = previous; });
}

function responseCapture() {
  const res = {
    statusCode: 200,
    body: null as any,
    status(code: number) { this.statusCode = code; return this; },
    json(payload: any) { this.body = payload; return this; },
    once() { return this; },
  };
  return res as unknown as Response & { statusCode: number; body: any };
}

function makeReq(overrides: Partial<Request> = {}): Request {
  return {
    user: { id: IDS.employer, role: 'employer', accountStatus: 'active', fullName: 'Employer Owner' },
    query: {},
    params: {},
    body: {},
    protocol: 'https',
    get: () => 'api.granvia.test',
    ...overrides,
  } as unknown as Request;
}

// ── 1. Pure Unit & Domain Policy Tests ───────────────────────────────────────

test('custom-duration payroll is aligned to completed periods from job commencement', () => {
  assert.equal(payrollPeriodFrequency(new Date('2026-12-01'), new Date('2026-12-10'), 'Custom', 10), 'Custom');
  assert.doesNotThrow(() => assertCustomPeriodAligned(new Date('2026-12-11'), new Date('2026-12-20'), new Date('2026-12-01'), 10));
  assert.throws(() => assertCustomPeriodAligned(new Date('2026-12-10'), new Date('2026-12-19'), new Date('2026-12-01'), 10), /10-day boundary/);
  assert.throws(() => payrollPeriodFrequency(new Date('2026-12-01'), new Date('2026-12-09'), 'Custom', 10), /exactly 10/);
  assert.throws(() => assertPayrollPeriodClosed(new Date('2099-01-01')), /must be complete/);
});

test('custom-duration attendance approval defers to payroll without a daily credit', () => {
  assert.equal(classifyAttendancePaymentType('Custom'), 'custom');
  const decision = resolveAttendanceSettlement({ paymentType: 'Custom', totalHours: 8, jobAmount: 5000 });
  assert.equal(decision.workflow, 'payroll');
  assert.equal(decision.amount, null);
});

test('interview transition policy separates Employer and Associate actions', () => {
  assert.equal(normalizeInterviewStatus('requested'), 'pending');
  assert.equal(canAssociateRespondToInterview('pending', 'accepted'), true);
  assert.equal(canAssociateRespondToInterview('scheduled', 'rejected'), false);
  assert.equal(canAssociateRespondToInterview('cancelled', 'accepted'), false);
  assert.equal(canEmployerTransitionInterview('pending', 'scheduled'), true);
  assert.equal(canEmployerTransitionInterview('accepted', 'scheduled'), true);
  assert.equal(canEmployerTransitionInterview('scheduled', 'completed'), true);
  assert.equal(canEmployerTransitionInterview('completed', 'scheduled'), false);
  assert.equal(canEmployerTransitionInterview('cancelled', 'scheduled'), false);
});

// ── 2. Static Migration & Source Contract Tests ──────────────────────────────

test('Sub-Phase 2 migration preserves history and enforces concurrency constraints', () => {
  const sql = fs.readFileSync(path.resolve('prisma/migrations/20261212100000_sub_phase_2_recruitment/migration.sql'), 'utf8');
  assert.match(sql, /job_applications_job_guard_unique/);
  assert.match(sql, /interview_requests_active_unique/);
  assert.match(sql, /payroll_results_regular_period_unique/);
  assert.match(sql, /regular_period_key/);
  assert.match(sql, /trg_payroll_results_regular_period_key/);
  assert.match(sql, /AFTER INSERT, UPDATE/);
  assert.match(sql, /WHERE \[employer_user_id\] IS NOT NULL/);
  assert.match(sql, /interview_request_audits/);
  assert.match(sql, /THROW 51000/);
  assert.match(sql, /THROW 51001/);
  assert.match(sql, /THROW 51002/);
  assert.doesNotMatch(sql, /DELETE\s+FROM\s+\[dbo\]\.\[(job_applications|interview_requests)\]/i);
});

test('discovery implementation does not expose restricted identity or financial fields', () => {
  const source = fs.readFileSync(path.resolve('src/controllers/associateDiscoveryController.ts'), 'utf8');
  const responseBlock = source.slice(source.indexOf('associates: withinRadius'), source.indexOf('async function hasDiscoveryAccess'));
  assert.doesNotMatch(responseBlock, /bankAccountNumber|bankIfsc|aadhaarLastFour|address:/);
  assert.match(responseBlock, /roundCoordinate/);
  assert.match(source, /Create an interview request before accessing Associate contact details/);
});

test('shared coordinate validator rejects 0,0, null, NaN, and out-of-range coordinates', () => {
  assert.equal(validCoordinate(19.076, -90, 90), true);
  assert.equal(hasValidCoordinates(19.076, 72.8777), true);
  assert.equal(hasValidCoordinates(0, 0), false);
  assert.equal(hasValidCoordinates(0, 72.8777), false);
  assert.equal(hasValidCoordinates(91, 72.8777), false);
  assert.equal(hasValidCoordinates(19.076, 181), false);
  assert.equal(hasValidCoordinates(null, 72.8777), false);
});

// ── Associate Discovery Controller tests ─────────────────────────────────────

function setupDiscoveryMocks(t: any, options: {
  siteId?: string;
  jobId?: string;
  guardRequests?: any[];
  applications?: any[];
} = {}) {
  mock(t, prisma.employerCompany, 'findFirst', async ({ where }: any) => (
    where.id === IDS.company && where.employerUserId === IDS.employer
      ? { id: IDS.company, companyName: 'Acme Security' }
      : null
  ));
  mock(t, prisma.companySite, 'findFirst', async ({ where }: any) => (
    where.id === IDS.site && where.companyId === IDS.company
      ? { id: IDS.site, siteName: 'Mumbai HQ', latitude: new Prisma.Decimal('19.076000'), longitude: new Prisma.Decimal('72.877700'), city: 'Mumbai', state: 'Maharashtra' }
      : null
  ));
  mock(t, prisma.companySite, 'findMany', async () => [
    { id: IDS.site, siteName: 'Mumbai HQ', city: 'Mumbai', state: 'Maharashtra', latitude: new Prisma.Decimal('19.076000'), longitude: new Prisma.Decimal('72.877700'), status: 'active' },
  ]);
  mock(t, prisma.jobPost, 'findFirst', async ({ where }: any) => (
    where.id === IDS.job1 && where.companyId === IDS.company
      ? { id: IDS.job1, title: 'Day Security Guard', guardType: 'security_guard', category: 'Security', requiredSkills: '["Patrolling"]' }
      : null
  ));
  mock(t, prisma.jobPost, 'findMany', async () => [
    { id: IDS.job1, title: 'Day Security Guard', guardType: 'security_guard', category: 'Security', status: 'active' },
    { id: IDS.job2, title: 'Night Supervisor', guardType: 'supervisor', category: 'Security', status: 'active' },
  ]);
  mock(t, prisma.associateType, 'findMany', async () => [
    { code: 'security_guard', name: 'Security Guard' },
    { code: 'supervisor', name: 'Supervisor' },
  ]);
  mock(t, prisma.guardAvailability, 'findMany', async ({ where }: any) => {
    if (where.guardUserId?.in) {
      return [
        { guardUserId: IDS.guard1, durationHours: 8, frequency: 'Regular', days: '["Mon","Tue"]', startTime: '09:00' },
      ];
    }
    return [{ guardUserId: IDS.guard1 }, { guardUserId: IDS.guard2 }, { guardUserId: IDS.guardZeroCoords }];
  });
  mock(t, prisma.jobApplication, 'findMany', async ({ where }: any) => {
    if (where?.status?.in) return [{ guardUserId: IDS.guard2 }]; // guard2 is actively hired elsewhere
    return options.applications ?? [];
  });
  mock(t, prisma.guardProfile, 'findMany', async ({ where }: any) => {
    const excluded = new Set(where.userId?.notIn ?? []);
    const all = [
      {
        userId: IDS.guard1,
        employeeId: 'GREMP001',
        fullName: 'Ravi Kumar',
        city: 'Mumbai',
        state: 'Maharashtra',
        skills: '["Patrolling","CCTV"]',
        languages: '["Hindi","English"]',
        experience: '4 years',
        qualification: '12th Pass',
        verificationStatus: 'verified',
        aadhaarStatus: 'verified',
        policeVerificationStatus: 'verified',
        avatarUrl: 'https://cdn.example.test/ravi.jpg',
        latitude: new Prisma.Decimal('19.082345'),
        longitude: new Prisma.Decimal('72.881234'),
        mobile: '9876543210',
        user: { fullName: 'Ravi Kumar', profileType: 'security_guard', accountStatus: 'active' },
      },
      {
        userId: IDS.guardZeroCoords,
        employeeId: 'GREMP003',
        fullName: 'Missing Pin Associate',
        city: 'Mumbai',
        state: 'Maharashtra',
        skills: '["Patrolling"]',
        languages: '["Hindi"]',
        experience: '2 years',
        qualification: '10th Pass',
        verificationStatus: 'pending',
        aadhaarStatus: 'pending',
        policeVerificationStatus: 'pending',
        avatarUrl: null,
        latitude: new Prisma.Decimal('0'),
        longitude: new Prisma.Decimal('0'),
        mobile: '9876543219',
        user: { fullName: 'Missing Pin Associate', profileType: 'security_guard', accountStatus: 'active' },
      },
    ];
    return all.filter(item => !excluded.has(item.userId));
  });
  mock(t, prisma.interviewRequest, 'findMany', async () => options.guardRequests ?? [
    { id: IDS.interview1, guardUserId: IDS.guard1, jobId: IDS.job1, status: 'pending', preferredDate: null, preferredTime: null, scheduledAt: new Date('2026-12-20T10:00:00Z'), createdAt: new Date('2026-12-12T08:00:00Z'), job: { id: IDS.job1, title: 'Day Security Guard' } },
  ]);
}

test('discovery enforces company scope, excludes hired associates, rejects 0,0 coords, rounds coordinates, and masks phone numbers', async t => {
  setupDiscoveryMocks(t);

  // Without site origin: guardZeroCoords stays in listing with null map coordinates and unmapped_count = 1
  const resNoOrigin = responseCapture();
  await discoveryController.index(makeReq({ query: { company_id: IDS.company } }), resNoOrigin);
  assert.equal(resNoOrigin.statusCode, 200);
  assert.equal(resNoOrigin.body.associates.length, 2);
  assert.equal(resNoOrigin.body.coordinate_summary.mapped_count, 1);
  assert.equal(resNoOrigin.body.coordinate_summary.unmapped_count, 1);
  const g1 = resNoOrigin.body.associates.find((a: any) => a.user_id === IDS.guard1);
  assert.equal(g1.employee_id, 'GREMP001');
  assert.equal(g1.map_latitude, 19.082);
  assert.equal(g1.map_longitude, 72.881);
  assert.equal(g1.mobile, undefined);
  assert.equal(g1.interview_request, null); // jobId=null general scope does not match job1 interview!
  assert.equal(g1.interview_requests.length, 1);

  // With site origin + job_id=job1: guardZeroCoords excluded from radius search & counted; job1 interview matched
  const resWithOrigin = responseCapture();
  await discoveryController.index(makeReq({ query: { company_id: IDS.company, site_id: IDS.site, job_id: IDS.job1, radius_km: '25' } }), resWithOrigin);
  assert.equal(resWithOrigin.body.associates.length, 1);
  assert.equal(resWithOrigin.body.coordinate_summary.excluded_missing_coordinates_count, 1);
  assert.equal(resWithOrigin.body.associates[0].interview_request.id, IDS.interview1);
  assert.ok(resWithOrigin.body.associates[0].distance_km <= 25);

  // Foreign company blocked (404)
  await assert.rejects(
    discoveryController.index(makeReq({ user: { id: IDS.otherEmployer, role: 'employer', accountStatus: 'active' } as any, query: { company_id: IDS.company } }), responseCapture()),
    err => err instanceof HttpError && err.status === 404
  );
});

test('discovery profile redacts confidential other-employer details and gates document downloads behind company application', async t => {
  mock(t, prisma.employerCompany, 'findFirst', async () => ({ id: IDS.company, companyName: 'Acme Security' }));
  mock(t, prisma.guardAvailability, 'findFirst', async () => ({ id: 'avail-1' }));
  mock(t, prisma.guardAvailability, 'findMany', async () => [{ id: 'avail-1', durationHours: 8, frequency: 'Regular', days: '["Mon"]', startTime: '09:00' }]);
  mock(t, prisma.user, 'findFirst', async () => ({
    id: IDS.guard1, role: 'guard', accountStatus: 'active', fullName: 'Ravi Kumar', profileType: 'security_guard', avatarUrl: null,
    guardProfile: {
      employeeId: 'GREMP001', fullName: 'Ravi Kumar', city: 'Mumbai', state: 'Maharashtra',
      avatarUrl: 'https://cdn.example.test/ravi.jpg', skills: '["Patrolling"]', languages: '["Hindi"]',
      experience: '4 years', qualification: '12th Pass', verificationStatus: 'verified', aadhaarStatus: 'verified', policeVerificationStatus: 'verified',
    },
  }));
  mock(t, prisma.associateType, 'findFirst', async () => ({ name: 'Security Guard' }));
  mock(t, prisma.jobApplication, 'findFirst', async () => null); // No active employment & no company application yet
  mock(t, prisma.jobApplication, 'findMany', async () => [
    {
      id: 'hist-other', employerUserId: IDS.otherEmployer, companyId: '99999999-0000-4000-8000-000000000001', status: 'completed',
      appliedAt: new Date('2026-01-10'), reviewedAt: new Date('2026-01-11'),
      job: { title: 'Confidential Bank Vault Guard', guardType: 'security_guard', startDate: new Date('2026-01-15'), endDate: new Date('2026-06-15'), company: { companyName: 'Secret Rival Corp' }, site: { siteName: 'Secret Vault Street 99' } },
    },
  ]);
  mock(t, prisma.guardDocument, 'findMany', async () => [
    { id: 'doc-1', documentType: 'police_verification', status: 'verified', filePath: 'guard-documents/g1/pv.pdf', fileName: 'pv.pdf', reviewedAt: new Date(), createdAt: new Date() },
  ]);
  mock(t, prisma.interviewRequest, 'findMany', async () => []);

  const res = responseCapture();
  await discoveryController.show(makeReq({ params: { guard: IDS.guard1 }, query: { company_id: IDS.company } }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.associate.employee_id, 'GREMP001');
  assert.equal(res.body.associate.has_company_application, false);
  assert.equal(res.body.employment_history[0].is_own_company, false);
  assert.equal(res.body.employment_history[0].employer_label, 'Verified Prior Assignment');
  assert.equal(res.body.employment_history[0].job.company, null);
  assert.equal(res.body.employment_history[0].job.site, null);
  assert.equal(JSON.stringify(res.body).includes('Secret Rival Corp'), false);
  assert.equal(JSON.stringify(res.body).includes('Secret Vault Street 99'), false);
  assert.equal(res.body.documents[0].download_url, null);
});

test('contact reveal requires active interview or company application and logs access', async t => {
  mock(t, prisma.employerCompany, 'findFirst', async () => ({ id: IDS.company, companyName: 'Acme Security' }));
  mock(t, prisma.jobApplication, 'findFirst', async () => null);
  mock(t, prisma.interviewRequest, 'findFirst', async () => null);
  mock(t, prisma.user, 'findFirst', async () => ({ id: IDS.guard1, mobile: '9876543210', guardProfile: { mobile: '9876543210' } }));

  await assert.rejects(
    discoveryController.contact(makeReq({ params: { guard: IDS.guard1 }, query: { company_id: IDS.company } }), responseCapture()),
    err => err instanceof HttpError && err.status === 403
  );

  // Now authorize via active interview request
  mock(t, prisma.interviewRequest, 'findFirst', async () => ({ id: IDS.interview1 }));
  const res = responseCapture();
  await discoveryController.contact(makeReq({ params: { guard: IDS.guard1 }, query: { company_id: IDS.company } }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.mobile, '9876543210');
  assert.equal(res.body.tel_url, 'tel:9876543210');
});

// ── Interview Request Lifecycle & Concurrency tests ──────────────────────────

test('interview store prevents duplicates, logs audit & notification, and allows different jobs', async t => {
  mock(t, prisma.employerCompany, 'findFirst', async () => ({ id: IDS.company, companyName: 'Acme Security' }));
  mock(t, prisma.user, 'findFirst', async () => ({ id: IDS.guard1, fullName: 'Ravi Kumar' }));
  mock(t, prisma.jobPost, 'findFirst', async ({ where }: any) => ({ id: where.id, title: where.id === IDS.job1 ? 'Job One' : 'Job Two' }));
  mock(t, prisma.guardAvailability, 'findFirst', async () => ({ id: 'avail-1' }));
  mock(t, prisma.jobApplication, 'findFirst', async () => null);

  let auditWritten: any = null;
  let notificationWritten: any = null;
  let existingForJob: string | null = null;

  mock(t, prisma, '$transaction', async (fn: any) => fn({
    interviewRequest: {
      findFirst: async ({ where }: any) => (existingForJob === where.jobId ? { id: IDS.interview1 } : null),
      create: async ({ data }: any) => ({ id: IDS.interview1, ...data, createdAt: new Date(), updatedAt: new Date() }),
    },
    interviewRequestAudit: { create: async ({ data }: any) => { auditWritten = data; return data; } },
    notification: { create: async ({ data }: any) => { notificationWritten = data; return data; } },
  }));

  const createRes = responseCapture();
  await interviewController.store(makeReq({
    body: { guard_user_id: IDS.guard1, company_id: IDS.company, job_id: IDS.job1, request_type: 'Phone Call', scheduled_at: '2026-12-20T10:00:00Z', message: 'Call at 10 AM' },
  }), createRes);
  assert.equal(createRes.statusCode, 201);
  assert.equal(auditWritten.action, 'requested');
  assert.equal(notificationWritten.userId, IDS.guard1);
  assert.equal(notificationWritten.type, 'interview_request');

  // Duplicate active request for same job throws 409
  existingForJob = IDS.job1;
  await assert.rejects(
    interviewController.store(makeReq({
      body: { guard_user_id: IDS.guard1, company_id: IDS.company, job_id: IDS.job1, request_type: 'Offline Interview', scheduled_at: '2026-12-21T10:00:00Z' },
    }), responseCapture()),
    err => err instanceof HttpError && err.status === 409
  );

  // Different job (job2) succeeds
  const job2Res = responseCapture();
  await interviewController.store(makeReq({
    body: { guard_user_id: IDS.guard1, company_id: IDS.company, job_id: IDS.job2, request_type: 'Video Interview', scheduled_at: '2026-12-22T10:00:00Z' },
  }), job2Res);
  assert.equal(job2Res.statusCode, 201);
});

test('associate interview response is atomic, enforces ownership, and rejects cancelled or repeated requests', async t => {
  let currentRow: any = { id: IDS.interview1, guardUserId: IDS.guard1, employerUserId: IDS.employer, status: 'pending', message: 'Initial' };
  let auditAction: string | null = null;
  let notifiedEmployer: string | null = null;

  mock(t, prisma, '$transaction', async (fn: any) => fn({
    interviewRequest: {
      findUnique: async () => currentRow,
      updateMany: async ({ where, data }: any) => {
        if (!where.status.in.includes(currentRow.status)) return { count: 0 };
        currentRow = { ...currentRow, status: data.status };
        return { count: 1 };
      },
      findUniqueOrThrow: async () => currentRow,
    },
    interviewRequestAudit: { create: async ({ data }: any) => { auditAction = data.action; return data; } },
    notification: { create: async ({ data }: any) => { notifiedEmployer = data.userId; return data; } },
  }));

  // Wrong associate denied
  await assert.rejects(
    interviewController.guardRespond(makeReq({
      user: { id: IDS.guard2, role: 'guard', accountStatus: 'active', fullName: 'Other Guard' } as any,
      params: { interviewRequest: IDS.interview1 },
      body: { status: 'accepted' },
    }), responseCapture()),
    err => err instanceof HttpError && err.status === 403
  );

  // Correct associate accepts pending request
  const res = responseCapture();
  await interviewController.guardRespond(makeReq({
    user: { id: IDS.guard1, role: 'guard', accountStatus: 'active', fullName: 'Ravi Kumar' } as any,
    params: { interviewRequest: IDS.interview1 },
    body: { status: 'accepted' },
  }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.status, 'accepted');
  assert.equal(auditAction, 'accepted');
  assert.equal(notifiedEmployer, IDS.employer);

  // Repeated response fails closed with 409
  await assert.rejects(
    interviewController.guardRespond(makeReq({
      user: { id: IDS.guard1, role: 'guard', accountStatus: 'active', fullName: 'Ravi Kumar' } as any,
      params: { interviewRequest: IDS.interview1 },
      body: { status: 'rejected' },
    }), responseCapture()),
    err => err instanceof HttpError && err.status === 409
  );
});

test('employer cannot cancel another employer interview or reopen terminal state', async t => {
  mock(t, prisma.interviewRequest, 'findUnique', async () => ({
    id: IDS.interview1, employerUserId: IDS.employer, companyId: IDS.company, guardUserId: IDS.guard1, status: 'cancelled',
  }));

  await assert.rejects(
    interviewController.update(makeReq({
      user: { id: IDS.otherEmployer, role: 'employer', accountStatus: 'active' } as any,
      params: { interviewRequest: IDS.interview1 },
      body: { status: 'cancelled' },
    }), responseCapture()),
    err => err instanceof HttpError && err.status === 403
  );

  await assert.rejects(
    interviewController.update(makeReq({
      params: { interviewRequest: IDS.interview1 },
      body: { status: 'scheduled', scheduled_at: '2026-12-25T10:00:00Z' },
    }), responseCapture()),
    err => err instanceof HttpError && err.status === 409
  );
});

// ── Corporate Employee Parity & Company Scope Isolation ──────────────────────

test('corporate employee recruitment endpoints enforce company.associates and company isolation', async t => {
  const companyObj = { id: IDS.company, employerUserId: IDS.employer, accountStatus: 'active', companyName: 'Assigned Corp' };
  const employerUser = { id: IDS.employer, role: 'employer', accountStatus: 'active', fullName: 'Employer Owner' };
  let permissions = '["company.associates"]';

  mock(t, prisma.staffMember, 'findUnique', async () => ({
    id: IDS.staffMember,
    userId: IDS.staffUser,
    employerUserId: IDS.employer,
    companyId: IDS.company,
    status: 'Active',
    company: companyObj,
    roleMaster: { status: 'active', permissions },
  }));
  mock(t, prisma.user, 'findUnique', async () => employerUser);
  mock(t, prisma.employerCompany, 'findFirst', async () => companyObj);
  mock(t, prisma.delegatedCompanyAudit, 'create', async () => ({}));
  mock(t, prisma.interviewRequest, 'findFirst', async ({ where }: any) => (
    where.id === IDS.interview1 && where.companyId === IDS.company ? { id: IDS.interview1 } : null
  ));
  mock(t, prisma.interviewRequest, 'findUnique', async () => ({
    id: IDS.interview1, employerUserId: IDS.employer, companyId: IDS.company, guardUserId: IDS.guard1, status: 'pending',
  }));
  mock(t, prisma, '$transaction', async (fn: any) => fn({
    interviewRequest: { update: async ({ data }: any) => ({ id: IDS.interview1, ...data, guardUserId: IDS.guard1, status: data.status }) },
    interviewRequestAudit: { create: async () => ({}) },
    notification: { create: async () => ({}) },
  }));

  // Authorized corporate employee can cancel a company interview via managed-companies action
  const patchReq = makeReq({
    user: { id: IDS.staffUser, role: 'employer_employee', accountStatus: 'active', fullName: 'HR Staff' } as any,
    params: { company: IDS.company, department: 'hr', resource: 'interview-requests', record: IDS.interview1 },
    body: { status: 'cancelled' },
    method: 'PATCH',
  });
  const patchRes = responseCapture();
  await adminCompanyController.action(patchReq, patchRes);
  assert.equal(patchRes.statusCode, 200);
  assert.equal(patchRes.body.status, 'cancelled');

  // Employee without company.associates is blocked from discoveryProfile and discoveryContact
  permissions = '["company.jobs"]';
  await assert.rejects(
    adminCompanyController.discoveryProfile(makeReq({
      user: { id: IDS.staffUser, role: 'employer_employee', accountStatus: 'active', fullName: 'Jobs Staff' } as any,
      params: { company: IDS.company, guard: IDS.guard1 },
    }), responseCapture()),
    err => err instanceof HttpError && err.status === 403
  );
  await assert.rejects(
    adminCompanyController.discoveryContact(makeReq({
      user: { id: IDS.staffUser, role: 'employer_employee', accountStatus: 'active', fullName: 'Jobs Staff' } as any,
      params: { company: IDS.company, guard: IDS.guard1 },
    }), responseCapture()),
    err => err instanceof HttpError && err.status === 403
  );
});

// ── Associate Deletion & Audit Retention Safety ──────────────────────────────

// ── 3. Mocked Controller Authorization & Business Workflow Tests ─────────────

test('adminGuardController.destroy blocks deletion when protected interview/employment/financial history exists and succeeds for disposable accounts', async t => {
  mock(t, prisma.user, 'findUnique', async () => ({ id: IDS.guard1, role: 'guard', isReviewAccount: false }));
  mock(t, prisma.supportTicket, 'findMany', async () => []);
  mock(t, prisma.associateWallet, 'findMany', async () => []);

  const zeroCounts = () => {
    mock(t, prisma.jobApplication, 'count', async () => 0);
    mock(t, prisma.interviewRequest, 'count', async () => 0);
    mock(t, prisma.interviewRequestAudit, 'count', async () => 0);
    mock(t, prisma.jobOffer, 'count', async () => 0);
    mock(t, prisma.agreement, 'count', async () => 0);
    mock(t, prisma.associatePartnerAgreement, 'count', async () => 0);
    mock(t, prisma.associatePartnerAgreementAudit, 'count', async () => 0);
    mock(t, prisma.attendanceRecord, 'count', async () => 0);
    mock(t, prisma.attendanceExceptionRequest, 'count', async () => 0);
    mock(t, prisma.attendanceAuditEvent, 'count', async () => 0);
    mock(t, prisma.payment, 'count', async () => 0);
    mock(t, prisma.payrollResult, 'count', async () => 0);
    mock(t, prisma.payrollPayment, 'count', async () => 0);
    mock(t, prisma.withdrawalRequest, 'count', async () => 0);
    mock(t, prisma.walletTransaction, 'count', async () => 0);
  };

  // Protected when interview audit / interview request exists (prevents FK crash and preserves history)
  zeroCounts();
  mock(t, prisma.interviewRequestAudit, 'count', async () => 1);
  await assert.rejects(
    adminGuardController.destroy(makeReq({ user: { id: IDS.ownerAdmin, role: 'super_admin', accountStatus: 'active' } as any, params: { guard: IDS.guard1 } }), responseCapture()),
    err => err instanceof HttpError && err.status === 409 && /Block or deactivate/i.test(err.message)
  );

  // Disposable profile with zero protected history deletes safely
  zeroCounts();
  let txCalled = false;
  mock(t, prisma.guardDocument, 'deleteMany', async () => ({ count: 0 }));
  mock(t, prisma.guardAvailability, 'deleteMany', async () => ({ count: 0 }));
  mock(t, prisma.guardAadhaarVerification, 'deleteMany', async () => ({ count: 0 }));
  mock(t, prisma.associateWallet, 'deleteMany', async () => ({ count: 0 }));
  mock(t, prisma.supportTicket, 'deleteMany', async () => ({ count: 0 }));
  mock(t, prisma.notification, 'deleteMany', async () => ({ count: 0 }));
  mock(t, prisma.emailOtp, 'deleteMany', async () => ({ count: 0 }));
  mock(t, prisma.personalAccessToken, 'deleteMany', async () => ({ count: 0 }));
  mock(t, prisma.guardProfile, 'deleteMany', async () => ({ count: 1 }));
  mock(t, prisma.user, 'delete', async () => ({ id: IDS.guard1 }));
  mock(t, prisma, '$transaction', async (ops: any[]) => { txCalled = true; return Promise.all(ops); });

  const delRes = responseCapture();
  await adminGuardController.destroy(makeReq({ user: { id: IDS.ownerAdmin, role: 'super_admin', accountStatus: 'active' } as any, params: { guard: IDS.guard1 } }), delRes);
  assert.equal(delRes.statusCode, 200);
  assert.equal(txCalled, true);
});

test('discovery profile, associate profile, and document email endpoints deny unauthorized employers with 403', async t => {
  mock(t, prisma.employerCompany, 'findFirst', async () => ({ id: IDS.company, companyName: 'Test Co' }));
  mock(t, prisma.guardAvailability, 'findFirst', async () => null);
  mock(t, prisma.jobApplication, 'findFirst', async () => null);

  // Discovery profile denies when guard has no active availability and no company application
  await assert.rejects(
    discoveryController.show(makeReq({
      params: { guard: IDS.guard1 },
      query: { company_id: IDS.company },
    }), responseCapture()),
    err => err instanceof HttpError && err.status === 403
  );

  // Also denies when hired elsewhere and unrelated to requesting company
  mock(t, prisma.guardAvailability, 'findFirst', async () => ({ id: 'avail-1' }));
  let appCall = 0;
  mock(t, prisma.jobApplication, 'findFirst', async () => {
    appCall += 1;
    // 1st call: activeEmployment -> hired elsewhere; 2nd call: relationship -> null
    return appCall === 1 ? { id: 'hired-elsewhere' } : null;
  });
  await assert.rejects(
    discoveryController.show(makeReq({
      params: { guard: IDS.guard1 },
      query: { company_id: IDS.company },
    }), responseCapture()),
    err => err instanceof HttpError && err.status === 403
  );

  // Associate profile controller denies unrelated employer
  mock(t, prisma.user, 'findFirst', async () => ({ id: IDS.guard1, role: 'guard', guardProfile: null }));
  mock(t, prisma.jobApplication, 'findFirst', async () => null);
  await assert.rejects(
    associateProfileController.show(makeReq({
      params: { guard: IDS.guard1 },
      query: {},
    }), responseCapture()),
    err => err instanceof HttpError && err.status === 403
  );

  // Document email endpoint denies unrelated employer before reading filesystem
  mock(t, prisma.guardDocument, 'findUnique', async () => ({
    id: 'doc-1',
    guardUserId: IDS.guard1,
    filePath: 'guard-documents/missing.pdf',
  }));
  await assert.rejects(
    guardDocumentController.emailDocument(makeReq({
      params: { document: 'doc-1' },
      body: { recipient_email: 'recruiter@example.test' },
    }), responseCapture()),
    err => err instanceof HttpError && err.status === 403
  );
});

// ── 4. Mounted Express HTTP Route Tests (with Mocked Prisma) ─────────────────

test('mounted Express routes enforce auth, roles, corporate permissions, and signed document downloads', async t => {
  const tokenHash = (secret: string) => crypto.createHash('sha256').update(secret).digest('hex');
  const tokensByHash = new Map<string, { id: bigint; user: { id: string; role: string; accountStatus: string; fullName: string } }>([
    [tokenHash('emp'), { id: 1n, user: { id: IDS.employer, role: 'employer', accountStatus: 'active', fullName: 'Employer Owner' } }],
    [tokenHash('guard'), { id: 2n, user: { id: IDS.guard1, role: 'guard', accountStatus: 'active', fullName: 'Ravi Kumar' } }],
    [tokenHash('staff'), { id: 3n, user: { id: IDS.staffUser, role: 'employer_employee', accountStatus: 'active', fullName: 'HR Staff' } }],
  ]);
  const usersById = new Map(Array.from(tokensByHash.values()).map(entry => [entry.user.id, entry.user]));
  let staffPermissions = '["company.associates"]';
  const companyObj = { id: IDS.company, employerUserId: IDS.employer, accountStatus: 'active', companyName: 'Assigned Corp' };

  mock(t, prisma.personalAccessToken, 'findUnique', async ({ where }: any) => {
    const entry = tokensByHash.get(where.token);
    return entry ? { id: entry.id, token: where.token, tokenableId: entry.user.id, tokenableType: 'App\\Models\\User', expiresAt: null } : null;
  });
  mock(t, prisma.personalAccessToken, 'update', async () => ({}));
  mock(t, prisma.user, 'findUnique', async ({ where }: any) => usersById.get(where.id) ?? null);
  mock(t, prisma.employerCompany, 'findFirst', async () => companyObj);
  mock(t, prisma.employerCompany, 'findUnique', async () => companyObj);
  mock(t, prisma.companySite, 'findFirst', async () => null);
  mock(t, prisma.companySite, 'findMany', async () => []);
  mock(t, prisma.jobPost, 'findFirst', async () => null);
  mock(t, prisma.jobPost, 'findMany', async () => []);
  mock(t, prisma.guardAvailability, 'findMany', async () => []);
  mock(t, prisma.jobApplication, 'findMany', async () => []);
  mock(t, prisma.guardProfile, 'findMany', async () => []);
  mock(t, prisma.associateType, 'findMany', async () => []);
  mock(t, prisma.staffMember, 'findUnique', async () => ({
    id: IDS.staffMember,
    userId: IDS.staffUser,
    employerUserId: IDS.employer,
    companyId: IDS.company,
    status: 'Active',
    company: companyObj,
    roleMaster: { status: 'active', permissions: staffPermissions },
  }));
  mock(t, prisma.delegatedCompanyAudit, 'create', async () => ({}));
  mock(t, prisma.user, 'findFirst', async () => ({
    id: IDS.guard1,
    fullName: 'Ravi Kumar',
    mobile: '9876543210',
    email: 'ravi@example.test',
    accountStatus: 'active',
    guardProfile: { employeeId: 'GREMP001' },
  }));
  mock(t, prisma.guardAvailability, 'findFirst', async () => ({ id: 'avail-1' }));
  mock(t, prisma.jobApplication, 'findFirst', async () => null);
  mock(t, prisma.interviewRequest, 'findFirst', async () => ({ id: IDS.interview1, status: 'pending' }));

  const app = express();
  app.use(express.json());
  app.use('/api', fileRoutes);
  app.use('/api', employerRoutes);
  app.use('/api', adminCompanyRoutes);
  app.use('/api', guardRoutes);
  app.use(errorHandler);

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const base = `${origin}/api`;

  // 1. Unauthenticated access rejected with 401
  assert.equal((await fetch(`${base}/employer/associates/discover?company_id=${IDS.company}`)).status, 401);

  // 2. Role isolation: guard denied employer discovery & contact (403); employer denied guard interviews (403)
  assert.equal((await fetch(`${base}/employer/associates/discover?company_id=${IDS.company}`, { headers: { Authorization: 'Bearer 2|guard' } })).status, 403);
  assert.equal((await fetch(`${base}/employer/associates/${IDS.guard1}/contact?company_id=${IDS.company}`, { headers: { Authorization: 'Bearer 2|guard' } })).status, 403);
  assert.equal((await fetch(`${base}/guard/interview-requests`, { headers: { Authorization: 'Bearer 1|emp' } })).status, 403);

  // 3. Authenticated employer succeeds on discovery endpoint over HTTP
  const discoverRes = await fetch(`${base}/employer/associates/discover?company_id=${IDS.company}`, { headers: { Authorization: 'Bearer 1|emp' } });
  assert.equal(discoverRes.status, 200);
  const discoverBody = await discoverRes.json() as any;
  assert.deepEqual(discoverBody.associates, []);

  // 4. Corporate employee HTTP route requires company.associates permission for contact reveal
  const staffContactOk = await fetch(`${base}/managed-companies/${IDS.company}/hr/associates/${IDS.guard1}/contact`, { headers: { Authorization: 'Bearer 3|staff' } });
  assert.equal(staffContactOk.status, 200);
  assert.equal(((await staffContactOk.json()) as any).mobile, '9876543210');

  staffPermissions = '["company.jobs"]';
  const staffContactDenied = await fetch(`${base}/managed-companies/${IDS.company}/hr/associates/${IDS.guard1}/contact`, { headers: { Authorization: 'Bearer 3|staff' } });
  assert.equal(staffContactDenied.status, 403);

  // 5. Private file download endpoint rejects missing, tampered, and expired HMAC signatures (403)
  assert.equal((await fetch(`${base}/files/download?path=guard-documents/id.pdf`)).status, 403);
  const signedUrl = urlFor('guard-documents', 'nonexistent-test-doc.pdf', origin);
  assert.ok(signedUrl, 'Expected signed URL from urlFor');
  const parsedSigned = new URL(signedUrl);
  const tamperedUrl = new URL(signedUrl);
  tamperedUrl.searchParams.set('signature', '0'.repeat(64));
  assert.equal((await fetch(tamperedUrl.toString())).status, 403);

  const expiredUrl = new URL(signedUrl);
  expiredUrl.searchParams.set('expires', String(Date.now() - 60_000));
  assert.equal((await fetch(expiredUrl.toString())).status, 403);

  // Valid signature passes HMAC verification and proceeds to storage check (404 when absent on disk)
  assert.equal((await fetch(parsedSigned.toString())).status, 404);
});
