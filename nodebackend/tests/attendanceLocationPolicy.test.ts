import assert from 'node:assert/strict';
import test from 'node:test';
import { validateAttendanceLocation, type AttendanceLocationPolicy } from '../src/services/attendanceLocationPolicy';

const policy: AttendanceLocationPolicy = {
  accuracyValidationEnabled: true,
  preciseLocationRequired: true,
  maxAcceptedAccuracyMeters: 50,
  poorAccuracyThresholdMeters: 100,
  acquisitionTimeoutSeconds: 30,
  maxLocationAgeSeconds: 30,
  geofenceRadiusMeters: 250,
  siteVerificationRequired: true,
  boundaryUncertaintyPolicy: 'review',
  exceptionWorkflowEnabled: true,
  mockLocationPolicy: 'review',
  legacyCompatibilityPolicy: 'monitor',
  minimumSupportedAppVersion: null,
  policyVersion: 3,
  source: 'database',
};
const now = new Date('2026-12-08T10:00:00.000Z');
const site = { latitude: 30.9010, longitude: 75.8573, locationVerificationStatus: 'verified' };
const evidence = (overrides: Record<string, unknown> = {}) => ({
  latitude: 30.9011, longitude: 75.8573, accuracyMeters: 12, acquiredAt: new Date('2026-12-08T09:59:55.000Z'),
  permissionPrecision: 'precise' as const, mocked: false, source: 'native_expo', acquisitionDurationMs: 2500,
  contractVersion: 'v2' as const, ...overrides,
});

test('accepts a fresh precise accurate reading inside the verified site radius', () => {
  const result = validateAttendanceLocation({ policy, site, evidence: evidence(), now });
  assert.equal(result.ok, true); assert.equal(result.code, 'LOCATION_VERIFIED'); assert.ok((result.distanceMeters ?? 999) < 20);
});

test('rejects normal submission when approximate permission is reported', () => {
  const result = validateAttendanceLocation({ policy, site, evidence: evidence({ permissionPrecision: 'approximate' }), now });
  assert.equal(result.code, 'PRECISE_LOCATION_REQUIRED'); assert.equal(result.ok, false);
});

test('requires reacquisition or review when accuracy exceeds the accepted threshold', () => {
  const result = validateAttendanceLocation({ policy, site, evidence: evidence({ accuracyMeters: 75 }), now });
  assert.equal(result.code, 'LOCATION_ACCURACY_INSUFFICIENT');
  assert.equal(result.reviewAvailable, false);
});

test('offers review when accuracy exceeds the poor threshold', () => {
  const result = validateAttendanceLocation({ policy, site, evidence: evidence({ accuracyMeters: 125 }), now });
  assert.equal(result.code, 'LOCATION_REVIEW_REQUIRED');
  assert.equal(result.reviewAvailable, true);
});

test('rejects stale and future readings', () => {
  assert.equal(validateAttendanceLocation({ policy, site, evidence: evidence({ acquiredAt: new Date('2026-12-08T09:58:00.000Z') }), now }).code, 'LOCATION_STALE');
  assert.equal(validateAttendanceLocation({ policy, site, evidence: evidence({ acquiredAt: new Date('2026-12-08T10:01:00.000Z') }), now }).code, 'LOCATION_STALE');
});

test('requires accuracy and acquisition time for v2 strict validation', () => {
  assert.equal(validateAttendanceLocation({ policy, site, evidence: evidence({ accuracyMeters: null }), now }).code, 'LOCATION_METADATA_MISSING');
  assert.equal(validateAttendanceLocation({ policy, site, evidence: evidence({ acquiredAt: null }), now }).code, 'LOCATION_METADATA_MISSING');
});

test('classifies a clearly outside reading using uncertainty-aware distance', () => {
  const result = validateAttendanceLocation({ policy, site, evidence: evidence({ latitude: 30.9050, accuracyMeters: 20 }), now });
  assert.equal(result.code, 'LOCATION_OUTSIDE_GEOFENCE'); assert.ok((result.uncertaintyMinMeters ?? 0) > 250);
});

test('classifies uncertainty overlapping the geofence boundary for review', () => {
  const result = validateAttendanceLocation({ policy, site, evidence: evidence({ latitude: 30.9030, accuracyMeters: 40 }), now });
  assert.equal(result.code, 'LOCATION_BOUNDARY_UNCERTAIN'); assert.equal(result.status, 'review_required');
});

test('does not accept an unverified or invalid site when enforcement is enabled', () => {
  assert.equal(validateAttendanceLocation({ policy, site: { ...site, locationVerificationStatus: 'legacy_unverified' }, evidence: evidence(), now }).code, 'SITE_LOCATION_UNVERIFIED');
  assert.equal(validateAttendanceLocation({ policy, site: { latitude: null, longitude: null }, evidence: evidence(), now }).code, 'SITE_LOCATION_UNVERIFIED');
});

test('marks legacy clients as legacy accepted during monitor rollout', () => {
  const result = validateAttendanceLocation({ policy: { ...policy, siteVerificationRequired: false }, site, evidence: { latitude: 30.9011, longitude: 75.8573, contractVersion: 'legacy' }, now });
  assert.equal(result.ok, true); assert.equal(result.code, 'LOCATION_LEGACY_ACCEPTED');
});

test('blocks legacy clients only when the authorised policy says block', () => {
  const result = validateAttendanceLocation({ policy: { ...policy, siteVerificationRequired: false, legacyCompatibilityPolicy: 'block' }, site, evidence: { latitude: 30.9011, longitude: 75.8573, contractVersion: 'legacy' }, now });
  assert.equal(result.code, 'LOCATION_METADATA_MISSING');
});

test('routes a reported mock location to review without claiming tamper-proof detection', () => {
  const result = validateAttendanceLocation({ policy, site, evidence: evidence({ mocked: true }), now });
  assert.equal(result.code, 'LOCATION_MOCK_DETECTED'); assert.equal(result.status, 'review_required');
});

test('rejects impossible coordinate values', () => {
  const result = validateAttendanceLocation({ policy, site, evidence: evidence({ latitude: 120 }), now });
  assert.equal(result.code, 'LOCATION_INVALID');
});
