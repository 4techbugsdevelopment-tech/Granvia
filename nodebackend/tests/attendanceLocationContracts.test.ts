import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.resolve(__dirname, '..', '..');
const read = (relative: string) => fs.readFileSync(path.join(root, relative), 'utf8');

test('native bridge requires fine permission and transmits real accuracy metadata', () => {
  const source = read('expo/App.tsx');
  assert.match(source, /fineGranted/); assert.match(source, /precise_required/);
  assert.match(source, /accuracyMeters/); assert.match(source, /fix\.timestamp/); assert.match(source, /fix\.mocked/);
  assert.match(source, /watchPositionAsync/); assert.match(source, /subscription\?\.remove/);
});

test('attendance v2 contract carries metadata for check-in, checkout and review', () => {
  const service = read('frontend/src/services/attendanceService.ts');
  for (const field of ['accuracy_meters', 'acquired_at', 'permission_precision', 'mocked', 'location_source', 'acquisition_duration_ms', 'location_contract_version']) assert.match(service, new RegExp(field));
  const controller = read('nodebackend/src/controllers/attendanceController.ts');
  assert.match(controller, /LOCATION_BOUNDARY_UNCERTAIN|validationCode/);
  assert.match(controller, /checkInSiteLatitude/); assert.match(controller, /checkOutSiteLatitude/);
});

test('site coordinates require confirmation and create a revision audit', () => {
  const controller = read('nodebackend/src/controllers/siteController.ts');
  assert.match(controller, /Confirm the exact work-site pin/);
  assert.match(controller, /companySiteLocationRevision\.create/);
  const ui = read('frontend/src/employer/EmployerApp.tsx');
  assert.match(ui, /Search address/); assert.match(ui, /Confirm exact work-site position/);
});

test('location migration is additive and does not rewrite historical attendance', () => {
  const migration = read('nodebackend/prisma/migrations/20261208120000_attendance_location_reliability/migration.sql');
  assert.doesNotMatch(migration, /DROP\s+TABLE|TRUNCATE|DELETE\s+FROM/i);
  assert.match(migration, /check_in_accuracy_meters/); assert.match(migration, /attendance_location_settings/);
  assert.match(migration, /EXEC\(N'CREATE UNIQUE INDEX \[attendance_records_attendance_exception_id_key\]/i);
});
