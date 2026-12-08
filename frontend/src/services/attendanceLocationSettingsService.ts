import { apiClient } from '../lib/apiClient';

export type AttendanceLocationSettings = {
  accuracy_validation_enabled: boolean;
  precise_location_required: boolean;
  max_accepted_accuracy_meters: number;
  poor_accuracy_threshold_meters: number;
  acquisition_timeout_seconds: number;
  max_location_age_seconds: number;
  geofence_radius_meters: number;
  site_verification_required: boolean;
  boundary_uncertainty_policy: 'accept' | 'review' | 'reject';
  exception_workflow_enabled: boolean;
  mock_location_policy: 'audit' | 'review' | 'block';
  legacy_compatibility_policy: 'accept' | 'monitor' | 'block';
  minimum_supported_app_version: string | null;
  policy_version: number;
  source?: string;
};

export async function getAttendanceLocationSettings() {
  const { data } = await apiClient.get<AttendanceLocationSettings>('/admin/settings/attendance-location');
  return data;
}

export async function updateAttendanceLocationSettings(settings: AttendanceLocationSettings) {
  const { policy_version: _version, source: _source, ...payload } = settings;
  void _version;
  void _source;
  const { data } = await apiClient.patch<AttendanceLocationSettings>('/admin/settings/attendance-location', payload);
  return data;
}

export async function listAttendanceLocationSettingAudits() {
  const { data } = await apiClient.get('/admin/settings/attendance-location/audits');
  return data ?? [];
}
