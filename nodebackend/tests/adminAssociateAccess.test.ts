import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import type { AddressInfo } from 'node:net';
import type { Request } from 'express';
import { prisma } from '../src/prisma';
import { applyAdminAssociateAccess } from '../src/services/adminAssociateAccess';
import { requireAuth } from '../src/middleware/auth';
import { requireRole } from '../src/middleware/role';
import { asyncHandler } from '../src/utils/http';
import { errorHandler } from '../src/middleware/error';
import { logout, me } from '../src/controllers/authController';
import { initializeAdminAssociateAccess, getAdminAssociateId, exitAdminAssociateAccess, adminAssociateUrl } from '../../frontend/src/lib/adminAssociateAccess';

const actor = { id: '20000000-0000-4000-8000-000000000001', role: 'super_admin', fullName: 'Super Admin', accountStatus: 'active' };
const associate = { id: '20000000-0000-4000-8000-000000000002', role: 'guard', fullName: 'Example Associate', accountStatus: 'active', password: 'SECRET HASH' };
const otherAssociate = { ...associate, id: '20000000-0000-4000-8000-000000000003', fullName: 'Other Associate' };

function mockMethod(t: { after: (fn: () => void) => void }, object: any, key: string, fn: any) {
  const previous = object[key]; object[key] = fn;
  t.after(() => { object[key] = previous; });
  return { replace(next: any) { object[key] = next; } };
}

function req(path = '/api/guard/applications', user: any = actor, target: string | undefined = associate.id) {
  return { originalUrl: path, user: { ...user }, header: (name: string) => name.toLowerCase() === 'x-admin-associate-id' ? target : undefined } as unknown as Request;
}

test('ordinary requests retain the original account and do not load an associate', async t => {
  let reads = 0;
  mockMethod(t, prisma.user, 'findFirst', async () => { reads++; return associate; });
  const request = req('/api/auth/me');
  request.header = (() => undefined) as any;
  await applyAdminAssociateAccess(request);
  assert.equal(request.user!.id, actor.id);
  assert.equal(request.adminAssociateAccess, undefined);
  assert.equal(reads, 0);
});

test('active Super Admin gets associate scope and keeps the true actor separately', async t => {
  let lookup: any;
  mockMethod(t, prisma.user, 'findFirst', async (args: any) => { lookup = args; return associate; });
  const request = req();
  await applyAdminAssociateAccess(request);
  assert.deepEqual(lookup.where, { id: associate.id, role: 'guard', accountStatus: { not: 'deleted' } });
  assert.equal(request.user!.id, associate.id);
  assert.equal(request.user!.role, 'guard');
  assert.equal(request.adminAssociateAccess!.actor_id, actor.id);
  assert.equal(request.adminAssociateAccess!.associate_id, associate.id);
});

test('Super Admin may manage a blocked associate without changing saved status', async t => {
  const blocked = { ...associate, accountStatus: 'blocked' };
  mockMethod(t, prisma.user, 'findFirst', async () => blocked);
  const request = req();
  await applyAdminAssociateAccess(request);
  assert.equal(request.user!.accountStatus, 'active');
  assert.equal(request.adminAssociateAccess!.associate_status, 'blocked');
  assert.equal(blocked.accountStatus, 'blocked');
});

test('non-Super-Admin users and inactive Super Admins cannot request associate access', async () => {
  for (const role of ['guard', 'admin_employee', 'employer', 'sub_admin', 'sales_executive', 'operations', 'finance']) {
    await assert.rejects(applyAdminAssociateAccess(req('/api/guard/applications', { ...actor, role })), /Only an active Super Admin/);
  }
  for (const accountStatus of ['inactive', 'blocked', 'pending']) {
    await assert.rejects(applyAdminAssociateAccess(req('/api/guard/applications', { ...actor, accountStatus })), /Only an active Super Admin/);
  }
});

test('invalid targets and requests outside associate/self APIs fail closed', async t => {
  mockMethod(t, prisma.user, 'findFirst', async () => null);
  await assert.rejects(applyAdminAssociateAccess(req()), /not found/);
  await assert.rejects(applyAdminAssociateAccess(req('/api/auth/me', actor, 'invalid-id')));
  for (const path of ['/api/admin/guards', '/api/finance/withdrawals', '/api/employer/companies', '/api/auth/login', '/api/guard-other', '/api/me-other']) {
    await assert.rejects(applyAdminAssociateAccess(req(path)), /limited to the associate workspace/);
  }
});

test('auth/me serializes selected associate and managed access without credentials', async t => {
  mockMethod(t, prisma.user, 'findFirst', async () => associate);
  mockMethod(t, prisma.guardProfile, 'findUnique', async ({ where }: any) => {
    assert.equal(where.userId, associate.id);
    return { userId: associate.id, fullName: associate.fullName };
  });
  const request = req('/api/auth/me');
  await applyAdminAssociateAccess(request);
  let body: any;
  await me(request, { json(value: any) { body = value; } } as any);
  assert.equal(body.user.id, associate.id);
  assert.equal(body.user.role, 'guard');
  assert.equal(body.user.admin_associate_access.actor_id, actor.id);
  assert.ok(!JSON.stringify(body).includes('SECRET HASH'));
});

test('managed logout keeps the Super Admin token while normal logout revokes it', async t => {
  let revoked = 0;
  mockMethod(t, prisma.personalAccessToken, 'deleteMany', async () => { revoked++; return { count: 1 }; });
  const request = req('/api/auth/logout');
  request.header = ((name: string) => name === 'authorization' ? 'Bearer 1|example' : associate.id) as any;
  const res = { json() {} } as any;
  await logout(request, res);
  assert.equal(revoked, 0);
  request.header = ((name: string) => name === 'authorization' ? 'Bearer 1|example' : undefined) as any;
  await logout(request, res);
  assert.equal(revoked, 1);
});

test('HTTP requests use separate associate scopes with the unchanged admin token', async t => {
  const token = mockMethod(t, prisma.personalAccessToken, 'findUnique', async () => ({ tokenableId: actor.id, tokenableType: 'App\\Models\\User', id: 1n, expiresAt: null }));
  mockMethod(t, prisma.personalAccessToken, 'update', async () => ({}));
  const actorQuery = mockMethod(t, prisma.user, 'findUnique', async () => actor);
  mockMethod(t, prisma.user, 'findFirst', async ({ where }: any) => where.id === associate.id ? associate : where.id === otherAssociate.id ? otherAssociate : null);
  const app = express();
  app.use('/api', asyncHandler(requireAuth));
  app.get('/api/guard/applications', requireRole('guard'), (request, response) => response.json({ associate_id: request.user!.id, actor_id: request.adminAssociateAccess?.actor_id }));
  app.get('/api/admin/guards', requireRole('super_admin'), (request, response) => response.json({ admin_id: request.user!.id }));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const headers = { Authorization: 'Bearer 1|same-admin-token' };
  for (const target of [associate, otherAssociate]) {
    const response = await fetch(`${base}/api/guard/applications`, { headers: { ...headers, 'X-Admin-Associate-Id': target.id } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { associate_id: target.id, actor_id: actor.id });
  }
  const originalTab = await fetch(`${base}/api/admin/guards`, { headers });
  assert.equal(originalTab.status, 200);
  assert.deepEqual(await originalTab.json(), { admin_id: actor.id });
  assert.equal((await fetch(`${base}/api/admin/guards`, { headers: { ...headers, 'X-Admin-Associate-Id': associate.id } })).status, 403);
  actorQuery.replace(async () => ({ ...actor, accountStatus: 'blocked' }));
  assert.equal((await fetch(`${base}/api/guard/applications`, { headers: { ...headers, 'X-Admin-Associate-Id': associate.id } })).status, 403);
  actorQuery.replace(async () => actor);
  token.replace(async () => null);
  assert.equal((await fetch(`${base}/api/guard/applications`, { headers: { ...headers, 'X-Admin-Associate-Id': associate.id } })).status, 401);
});

test('tab scope survives reload, isolates associates, and never changes shared login', () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousSession = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  const previousLocal = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const sharedLogin = new Map([['granvia_api_token', 'unchanged-super-admin-token']]);
  const makeTab = (url: string) => {
    const storage = new Map<string, string>();
    const location = new URL(url);
    let destination = '';
    const tab = { location: { pathname: location.pathname, href: location.href, replace(value: string) { destination = value; } }, history: { replaceState(_state: unknown, _title: string, value: string) { const next = new URL(value, location.origin); tab.location.href = next.href; tab.location.pathname = next.pathname; } } };
    return { tab, storage, destination: () => destination };
  };
  const select = (tab: ReturnType<typeof makeTab>) => {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: tab.tab });
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: (key: string) => tab.storage.get(key) ?? null, setItem: (key: string, value: string) => tab.storage.set(key, value), removeItem: (key: string) => tab.storage.delete(key) } });
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => sharedLogin.get(key), setItem() { throw new Error('Shared login must not change'); }, removeItem() { throw new Error('Shared login must not change'); } } });
  };
  try {
    const original = makeTab('https://example.test/admin/guards'); select(original); initializeAdminAssociateAccess(); assert.equal(getAdminAssociateId(), null);
    const first = makeTab(`https://example.test${adminAssociateUrl(associate.id)}`); select(first); initializeAdminAssociateAccess(); assert.equal(getAdminAssociateId(), associate.id);
    assert.ok(!first.tab.location.href.includes('admin_associate')); initializeAdminAssociateAccess(); assert.equal(getAdminAssociateId(), associate.id);
    const second = makeTab(`https://example.test${adminAssociateUrl(otherAssociate.id)}`); select(second); initializeAdminAssociateAccess(); assert.equal(getAdminAssociateId(), otherAssociate.id);
    select(first); assert.equal(getAdminAssociateId(), associate.id); exitAdminAssociateAccess(); assert.equal(getAdminAssociateId(), null); assert.equal(first.destination(), '/admin/guards');
    select(second); assert.equal(getAdminAssociateId(), otherAssociate.id);
    select(original); assert.equal(getAdminAssociateId(), null); assert.equal(sharedLogin.get('granvia_api_token'), 'unchanged-super-admin-token');
  } finally {
    for (const [key, descriptor] of [['window', previousWindow], ['sessionStorage', previousSession], ['localStorage', previousLocal]] as const) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key);
    }
  }
});
