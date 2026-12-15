import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDashboardAreaStats, dashboardScopeForEmployer, validDashboardCoordinate } from '../src/controllers/dashboardOverviewController';
import { notificationDestinationPage } from '../src/controllers/notificationController';

test('dashboard map accepts valid non-zero coordinates and rejects invalid coordinates', () => {
  assert.equal(validDashboardCoordinate(28.6139, -90, 90), true);
  assert.equal(validDashboardCoordinate('77.2090', -180, 180), true);
  assert.equal(validDashboardCoordinate(0, -90, 90), false);
  assert.equal(validDashboardCoordinate(null, -90, 90), false);
  assert.equal(validDashboardCoordinate(181, -180, 180), false);
});

test('employer dashboard scope is always tied to the authenticated employer id', () => {
  assert.deepEqual(dashboardScopeForEmployer('employer-123'), { employerUserId: 'employer-123' });
});

test('shared dashboard area statistics aggregate associates and jobs with the same contract', () => {
  assert.deepEqual(
    buildDashboardAreaStats(
      [{ city: 'Delhi' }, { city: 'Delhi' }, { city: 'Noida' }],
      [{ site: { city: 'Delhi' } }, { site: { city: 'Gurugram' } }],
    ),
    [
      { city: 'Delhi', associates: 2, jobs: 1 },
      { city: 'Gurugram', associates: 0, jobs: 1 },
      { city: 'Noida', associates: 1, jobs: 0 },
    ],
  );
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
