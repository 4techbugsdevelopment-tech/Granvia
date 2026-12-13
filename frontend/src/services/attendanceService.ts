import { apiClient } from '../lib/apiClient';

function remap(record: any) {
  const { guard_profile, job, ...rest } = record;
  return { ...rest, guard_profiles: guard_profile ?? null, job_posts: job ?? null };
}

export type EmployerAttendanceFilters = Partial<{ site_id: string; guard_id: string; date_from: string; date_to: string; page: number; page_size: number }>;

export type EmployerAttendancePage = {
  items: any[];
  pagination: { page: number; page_size: number; total: number; total_pages: number };
};

export async function listEmployerAttendance(companyId?: string, filters?: EmployerAttendanceFilters) {
  const { data } = await apiClient.get('/employer/attendance', { params: { company_id: companyId, ...filters } });
  const rows = Array.isArray(data) ? data : data?.items ?? [];
  return rows.map(remap);
}

export async function getEmployerAttendancePage(companyId: string, filters: EmployerAttendanceFilters): Promise<EmployerAttendancePage> {
  const { data } = await apiClient.get('/employer/attendance', { params: { company_id: companyId, ...filters } });
  return { ...data, items: (data?.items ?? []).map(remap) };
}

export async function getEmployerAttendanceOptions(companyId: string): Promise<{ sites: { id: string; label: string; status: string }[]; associates: { id: string; employee_id: string; label: string }[] }> {
  const { data } = await apiClient.get('/employer/attendance/options', { params: { company_id: companyId } });
  return data;
}

export async function listEmployerAttendanceRequests(companyId?: string) {
  const { data } = await apiClient.get('/employer/attendance/exception-requests', { params: { company_id: companyId } });
  return data ?? [];
}

export async function updateAttendanceStatus(recordId: string, status: 'approved' | 'rejected', employerRemarks?: string) {
  const { data } = await apiClient.patch(`/employer/attendance/${recordId}/status`, {
    status,
    employer_remarks: employerRemarks,
  });
  return data;
}

export async function updateAttendanceRequestStatus(requestId: string, status: 'approved' | 'rejected', employerRemarks?: string) {
  const { data } = await apiClient.patch(`/employer/attendance/exception-requests/${requestId}/status`, {
    status,
    employer_remarks: employerRemarks,
  });
  return data;
}

// ── Guard-side attendance ─────────────────────────────────────────────────────

export async function listMyAttendance() {
  const { data } = await apiClient.get('/guard/attendance');
  return (data ?? []).map(remap);
}

export type AttendanceLocationPolicy = {
  accuracyValidationEnabled: boolean;
  preciseLocationRequired: boolean;
  maxAcceptedAccuracyMeters: number;
  poorAccuracyThresholdMeters: number;
  acquisitionTimeoutSeconds: number;
  maxLocationAgeSeconds: number;
  attendanceGeofenceRadiusMeters: number;
  siteVerificationRequired: boolean;
  exceptionWorkflowEnabled: boolean;
  policyVersion: number;
};

export type AttendanceLocationInput = {
  latitude?: number;
  longitude?: number;
  locationName?: string;
  accuracyMeters?: number | null;
  acquiredAt?: string | null;
  permissionPrecision?: 'precise' | 'approximate' | 'unavailable' | null;
  mocked?: boolean | null;
  locationSource?: string | null;
  acquisitionDurationMs?: number | null;
  locationContractVersion?: 'v2' | null;
  appVersion?: string | null;
};

function locationPayload(input: AttendanceLocationInput) {
  return {
    latitude: input.latitude,
    longitude: input.longitude,
    location_name: input.locationName,
    accuracy_meters: input.accuracyMeters,
    acquired_at: input.acquiredAt,
    permission_precision: input.permissionPrecision,
    mocked: input.mocked,
    location_source: input.locationSource,
    acquisition_duration_ms: input.acquisitionDurationMs,
    location_contract_version: input.locationContractVersion,
    app_version: input.appVersion,
  };
}

export async function getAttendanceConfiguration(): Promise<{ attendanceLocationEnabled: boolean; policy: AttendanceLocationPolicy }> {
  const { data } = await apiClient.get('/config/public');
  const policy = data?.attendance_location_policy ?? {};
  return {
    attendanceLocationEnabled: data?.location_capture_enabled !== false,
    policy: {
      accuracyValidationEnabled: policy.accuracy_validation_enabled === true,
      preciseLocationRequired: policy.precise_location_required === true,
      maxAcceptedAccuracyMeters: Number(policy.max_accepted_accuracy_meters ?? 50),
      poorAccuracyThresholdMeters: Number(policy.poor_accuracy_threshold_meters ?? 100),
      acquisitionTimeoutSeconds: Number(policy.acquisition_timeout_seconds ?? 30),
      maxLocationAgeSeconds: Number(policy.max_location_age_seconds ?? 30),
      attendanceGeofenceRadiusMeters: Number(data?.attendance_geofence_radius_meters ?? 250),
      siteVerificationRequired: policy.site_verification_required === true,
      exceptionWorkflowEnabled: policy.exception_workflow_enabled !== false,
      policyVersion: Number(policy.policy_version ?? 1),
    },
  };
}

export async function checkInAttendance(input: AttendanceLocationInput & {
  jobId?: string;
  guardRemarks?: string;
}) {
  const { data } = await apiClient.post('/guard/attendance/check-in', {
    job_id: input.jobId,
    guard_remarks: input.guardRemarks,
    ...locationPayload(input),
  });
  return remap(data);
}

export async function checkOutAttendance(recordId: string, input: AttendanceLocationInput & {
  guardRemarks?: string;
}) {
  const { data } = await apiClient.patch(`/guard/attendance/${recordId}/check-out`, {
    guard_remarks: input.guardRemarks,
    ...locationPayload(input),
  });
  return remap(data);
}

export async function requestAttendanceException(input: AttendanceLocationInput & {
  requestType: 'check_in' | 'check_out';
  message: string;
  jobId?: string;
  attendanceRecordId?: string;
}) {
  const { data } = await apiClient.post('/guard/attendance/exception-requests', {
    request_type: input.requestType,
    message: input.message,
    job_id: input.jobId,
    attendance_record_id: input.attendanceRecordId,
    ...locationPayload(input),
  });
  return data;
}

export async function saveHistoricalAttendance(input: {
  attendanceDate: string;
  inTime: string;
  outTime: string;
  checkInLatitude?: number;
  checkInLongitude?: number;
  checkInLocationName?: string;
  checkOutLatitude?: number;
  checkOutLongitude?: number;
  checkOutLocationName?: string;
  jobId?: string;
  guardRemarks?: string;
}) {
  const { data } = await apiClient.post('/guard/attendance/history', {
    attendance_date: input.attendanceDate,
    in_time: input.inTime,
    out_time: input.outTime,
    check_in_latitude: input.checkInLatitude,
    check_in_longitude: input.checkInLongitude,
    check_in_location_name: input.checkInLocationName,
    check_out_latitude: input.checkOutLatitude,
    check_out_longitude: input.checkOutLongitude,
    check_out_location_name: input.checkOutLocationName,
    job_id: input.jobId,
    guard_remarks: input.guardRemarks,
  });
  return remap(data);
}

export async function updateMyAttendance(recordId: string, input: {
  inTime: string;
  outTime: string;
  guardRemarks?: string;
}) {
  const { data } = await apiClient.patch(`/guard/attendance/${recordId}`, {
    in_time: input.inTime,
    out_time: input.outTime,
    guard_remarks: input.guardRemarks,
  });
  return remap(data);
}
