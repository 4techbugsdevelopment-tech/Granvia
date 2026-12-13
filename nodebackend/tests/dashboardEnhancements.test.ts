import assert from 'node:assert/strict';
import test from 'node:test';
import { validDashboardCoordinate } from '../src/controllers/dashboardOverviewController';
import { notificationDestinationPage } from '../src/controllers/notificationController';

test('dashboard map accepts valid non-zero coordinates and rejects invalid coordinates', () => {
  assert.equal(validDashboardCoordinate(28.6139, -90, 90), true);
  assert.equal(validDashboardCoordinate('77.2090', -180, 180), true);
  assert.equal(validDashboardCoordinate(0, -90, 90), false);
  assert.equal(validDashboardCoordinate(null, -90, 90), false);
  assert.equal(validDashboardCoordinate(181, -180, 180), false);
});

test('notification destinations stay within role-appropriate modules', () => {
  assert.equal(notificationDestinationPage('employer', 'attendance_exception'), 'attendance');
  assert.equal(notificationDestinationPage('employer', 'interview_scheduled'), 'interviews');
  assert.equal(notificationDestinationPage('employer', 'site_transfer'), 'sites');
  assert.equal(notificationDestinationPage('guard', 'associate_verification'), 'profile');
  assert.equal(notificationDestinationPage('guard', 'payroll_payment'), 'payslips');
  assert.equal(notificationDestinationPage('super_admin', 'company_approval'), 'employers');
  assert.equal(notificationDestinationPage('admin_employee', 'job_offer'), 'hiring');
  assert.equal(notificationDestinationPage('employer', 'legacy_info'), null);
});
