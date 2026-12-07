import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { prisma } from '../src/prisma';
import { requireAuth } from '../src/middleware/auth';
import { asyncHandler } from '../src/utils/http';
import { errorHandler } from '../src/middleware/error';

function mockMethod(t: { after: (fn: () => void) => void }, object: any, key: string, fn: any) {
  const previous = object[key]; object[key] = fn; t.after(() => { object[key] = previous; });
}

async function server(t: any, user: any) {
  mockMethod(t, prisma.personalAccessToken, 'findUnique', async () => ({ id: 1n, tokenableId: user.id, tokenableType: 'App\\Models\\User', expiresAt: null }));
  mockMethod(t, prisma.personalAccessToken, 'update', async () => ({}));
  mockMethod(t, prisma.user, 'findUnique', async () => user);
  mockMethod(t, prisma.reviewAccountAudit, 'create', async () => ({}));
  const app = express(); app.use(express.json()); app.use('/api', asyncHandler(requireAuth));
  app.get('/api/jobs', (_req, res) => res.json({ ok: true }));
  app.post('/api/employer/payments', (_req, res) => res.json({ unsafe: true }));
  app.post('/api/profile', (_req, res) => res.json({ changed: true }));
  app.use(errorHandler);
  const listener = app.listen(0, '127.0.0.1'); await new Promise<void>(resolve => listener.once('listening', resolve));
  t.after(() => { listener.closeAllConnections(); listener.close(); });
  return `http://127.0.0.1:${(listener.address() as AddressInfo).port}`;
}

test('review accounts require the operator-enabled isolated data mode', async t => {
  const oldEnabled = process.env.REVIEW_ACCOUNTS_ENABLED, oldMode = process.env.REVIEW_DATA_MODE;
  t.after(() => { process.env.REVIEW_ACCOUNTS_ENABLED = oldEnabled; process.env.REVIEW_DATA_MODE = oldMode; });
  delete process.env.REVIEW_ACCOUNTS_ENABLED; delete process.env.REVIEW_DATA_MODE;
  const base = await server(t, { id: '10000000-0000-4000-8000-000000000001', role: 'guard', accountStatus: 'active', isReviewAccount: true, reviewRevokedAt: null });
  const response = await fetch(`${base}/api/jobs`, { headers: { Authorization: 'Bearer 1|review' } });
  assert.equal(response.status, 403);
});

test('review accounts may read demo data but cannot initiate financial actions', async t => {
  const oldEnabled = process.env.REVIEW_ACCOUNTS_ENABLED, oldMode = process.env.REVIEW_DATA_MODE;
  process.env.REVIEW_ACCOUNTS_ENABLED = 'true'; process.env.REVIEW_DATA_MODE = 'isolated';
  t.after(() => { process.env.REVIEW_ACCOUNTS_ENABLED = oldEnabled; process.env.REVIEW_DATA_MODE = oldMode; });
  const base = await server(t, { id: '10000000-0000-4000-8000-000000000002', role: 'employer', accountStatus: 'active', isReviewAccount: true, reviewRevokedAt: null });
  assert.equal((await fetch(`${base}/api/jobs`, { headers: { Authorization: 'Bearer 1|review' } })).status, 200);
  assert.equal((await fetch(`${base}/api/employer/payments`, { method: 'POST', headers: { Authorization: 'Bearer 1|review', 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
});

test('review Super Admin is read-only even in the isolated environment', async t => {
  const oldEnabled = process.env.REVIEW_ACCOUNTS_ENABLED, oldMode = process.env.REVIEW_DATA_MODE;
  process.env.REVIEW_ACCOUNTS_ENABLED = 'true'; process.env.REVIEW_DATA_MODE = 'isolated';
  t.after(() => { process.env.REVIEW_ACCOUNTS_ENABLED = oldEnabled; process.env.REVIEW_DATA_MODE = oldMode; });
  const base = await server(t, { id: '10000000-0000-4000-8000-000000000003', role: 'super_admin', accountStatus: 'active', isReviewAccount: true, reviewRevokedAt: null });
  assert.equal((await fetch(`${base}/api/profile`, { method: 'POST', headers: { Authorization: 'Bearer 1|review', 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
});
