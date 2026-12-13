import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import { formatAssociateEmployeeId } from '../src/services/associateIdentityService';
import { simpleRateLimit } from '../src/middleware/simpleRateLimit';
import { desktopPortalForRole } from '../../frontend/src/lib/universalAuthRouting';

test('associate employee IDs retain three-digit padding and continue beyond GREMP999', () => {
  assert.equal(formatAssociateEmployeeId(1), 'GREMP001');
  assert.equal(formatAssociateEmployeeId(42), 'GREMP042');
  assert.equal(formatAssociateEmployeeId(999), 'GREMP999');
  assert.equal(formatAssociateEmployeeId(1000), 'GREMP1000');
  assert.equal(formatAssociateEmployeeId(123456789012345678n), 'GREMP123456789012345678');
  assert.throws(() => formatAssociateEmployeeId(0), /must be positive/);
});

test('employee ID formatting is unique for distinct sequence values', () => {
  const ids = Array.from({ length: 100 }, (_, index) => formatAssociateEmployeeId(index + 1));
  assert.equal(new Set(ids).size, 100);
  assert.equal(ids[0], 'GREMP001');
  assert.equal(ids[99], 'GREMP100');
});

test('universal desktop routing covers every supported account role', () => {
  assert.deepEqual(desktopPortalForRole('super_admin'), { mode: 'admin', path: '/admin' });
  assert.deepEqual(desktopPortalForRole('admin_employee'), { mode: 'admin', path: '/admin' });
  assert.deepEqual(desktopPortalForRole('employer'), { mode: 'employer', path: '/employer' });
  assert.deepEqual(desktopPortalForRole('employer_employee'), { mode: 'employer', path: '/employer' });
  assert.deepEqual(desktopPortalForRole('guard'), { mode: 'mobile', path: '/guard' });
  assert.deepEqual(desktopPortalForRole('sales_executive'), { mode: 'sales', path: '/sales' });
  assert.deepEqual(desktopPortalForRole('sub_admin'), { mode: 'subadmin', path: '/sub-admin' });
  assert.deepEqual(desktopPortalForRole('operations'), { mode: 'operations', path: '/operations' });
  assert.deepEqual(desktopPortalForRole('finance'), { mode: 'finance', path: '/finance' });
  assert.equal(desktopPortalForRole('unknown'), null);
});

test('identity migration is additive and retains UUID relationships', () => {
  const migration = fs.readFileSync(path.resolve('prisma/migrations/20261211120000_universal_associate_employee_id/migration.sql'), 'utf8');
  assert.match(migration, /ADD \[employee_number\] BIGINT NULL/);
  assert.match(migration, /CREATE SEQUENCE \[dbo\]\.\[guard_profile_employee_number_seq\]/);
  assert.match(migration, /DEFAULT \(NEXT VALUE FOR \[dbo\]\.\[guard_profile_employee_number_seq\]\)/);
  assert.match(migration, /ADD \[employee_id\] AS/);
  assert.match(migration, /PERSISTED/);
  assert.match(migration, /CREATE UNIQUE INDEX \[guard_profiles_employee_id_unique\]/);
  assert.match(migration, /CREATE UNIQUE INDEX \[guard_profiles_employee_number_unique\]/);
  assert.doesNotMatch(migration, /DROP TABLE|DROP COLUMN|ALTER COLUMN \[id\]/i);
});

test('authentication rate limiter blocks repeated attempts without mixing different identities', () => {
  const limiter = simpleRateLimit({
    windowMs: 60_000,
    max: 2,
    key: req => `test-auth:${req.ip}:${String(req.body?.email ?? '').toLowerCase()}`,
  });
  const request = (email: string) => ({ ip: '203.0.113.10', body: { email } }) as Request;
  const response = () => ({
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: undefined as unknown,
    setHeader(name: string, value: string) { this.headers[name] = value; },
    status(code: number) { this.statusCode = code; return this; },
    json(body: unknown) { this.body = body; return this; },
  }) as unknown as Response & { statusCode: number; headers: Record<string, string>; body: unknown };
  const run = (email: string) => {
    const res = response(); let allowed = false;
    limiter(request(email), res, (() => { allowed = true; }) as NextFunction);
    return { res, allowed };
  };

  assert.equal(run('one@example.com').allowed, true);
  assert.equal(run('one@example.com').allowed, true);
  const blocked = run('one@example.com');
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.res.statusCode, 429);
  assert.ok(blocked.res.headers['Retry-After']);
  assert.equal(run('two@example.com').allowed, true);
});
