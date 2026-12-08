import { Prisma } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../prisma';

export const ATTENDANCE_LOCATION_SETTING_ID = '00000000-0000-0000-0000-000000000001';

export type PermissionPrecision = 'precise' | 'approximate' | 'unavailable';
export type AttendanceLocationEvidence = {
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number | null;
  acquiredAt?: Date | null;
  permissionPrecision?: PermissionPrecision | null;
  mocked?: boolean | null;
  source?: string | null;
  acquisitionDurationMs?: number | null;
  contractVersion?: 'legacy' | 'v2';
};

export type AttendanceLocationPolicy = {
  accuracyValidationEnabled: boolean;
  preciseLocationRequired: boolean;
  maxAcceptedAccuracyMeters: number;
  poorAccuracyThresholdMeters: number;
  acquisitionTimeoutSeconds: number;
  maxLocationAgeSeconds: number;
  geofenceRadiusMeters: number;
  siteVerificationRequired: boolean;
  boundaryUncertaintyPolicy: 'accept' | 'review' | 'reject';
  exceptionWorkflowEnabled: boolean;
  mockLocationPolicy: 'audit' | 'review' | 'block';
  legacyCompatibilityPolicy: 'accept' | 'monitor' | 'block';
  minimumSupportedAppVersion: string | null;
  policyVersion: number;
  source: 'database' | 'environment_fallback';
};

export type LocationValidationCode =
  | 'LOCATION_VERIFIED'
  | 'LOCATION_LEGACY_ACCEPTED'
  | 'PRECISE_LOCATION_REQUIRED'
  | 'LOCATION_ACCURACY_INSUFFICIENT'
  | 'LOCATION_STALE'
  | 'LOCATION_METADATA_MISSING'
  | 'LOCATION_OUTSIDE_GEOFENCE'
  | 'LOCATION_BOUNDARY_UNCERTAIN'
  | 'LOCATION_REVIEW_REQUIRED'
  | 'SITE_LOCATION_UNVERIFIED'
  | 'LOCATION_MOCK_DETECTED'
  | 'LOCATION_INVALID';

export type LocationValidationResult = {
  ok: boolean;
  code: LocationValidationCode;
  status: 'verified' | 'legacy_accepted' | 'review_required' | 'rejected';
  reason: string | null;
  reviewAvailable: boolean;
  distanceMeters: number | null;
  radiusMeters: number;
  siteLatitude: number | null;
  siteLongitude: number | null;
  uncertaintyMinMeters: number | null;
  uncertaintyMaxMeters: number | null;
  policyVersion: number;
};

type PolicyDelegate = {
  findUnique(args: { where: { id: string } }): Promise<Record<string, unknown> | null>;
};

function allowedValue<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? value as T : fallback;
}

function environmentPolicy(): AttendanceLocationPolicy {
  const configured = env.attendanceLocationPolicy;
  return {
    accuracyValidationEnabled: configured.accuracyValidationEnabled,
    preciseLocationRequired: configured.preciseLocationRequired,
    maxAcceptedAccuracyMeters: configured.maxAcceptedAccuracyMeters,
    poorAccuracyThresholdMeters: Math.max(configured.maxAcceptedAccuracyMeters, configured.poorAccuracyThresholdMeters),
    acquisitionTimeoutSeconds: configured.acquisitionTimeoutSeconds,
    maxLocationAgeSeconds: configured.maxLocationAgeSeconds,
    geofenceRadiusMeters: Math.max(25, Math.round(env.attendanceGeofenceRadiusMeters)),
    siteVerificationRequired: configured.siteVerificationRequired,
    boundaryUncertaintyPolicy: allowedValue(configured.boundaryUncertaintyPolicy, ['accept', 'review', 'reject'] as const, 'review'),
    exceptionWorkflowEnabled: configured.exceptionWorkflowEnabled,
    mockLocationPolicy: allowedValue(configured.mockLocationPolicy, ['audit', 'review', 'block'] as const, 'review'),
    legacyCompatibilityPolicy: allowedValue(configured.legacyCompatibilityPolicy, ['accept', 'monitor', 'block'] as const, 'monitor'),
    minimumSupportedAppVersion: configured.minimumSupportedAppVersion,
    policyVersion: 1,
    source: 'environment_fallback',
  };
}

export async function getAttendanceLocationPolicy(): Promise<AttendanceLocationPolicy> {
  const fallback = environmentPolicy();
  const delegate = (prisma as unknown as { attendanceLocationSetting?: PolicyDelegate }).attendanceLocationSetting;
  if (!delegate) return fallback;
  try {
    const row = await delegate.findUnique({ where: { id: ATTENDANCE_LOCATION_SETTING_ID } });
    if (!row) return fallback;
    const maxAccepted = Number(row.maxAcceptedAccuracyMeters ?? fallback.maxAcceptedAccuracyMeters);
    return {
      accuracyValidationEnabled: Boolean(row.accuracyValidationEnabled),
      preciseLocationRequired: Boolean(row.preciseLocationRequired),
      maxAcceptedAccuracyMeters: maxAccepted,
      poorAccuracyThresholdMeters: Math.max(maxAccepted, Number(row.poorAccuracyThresholdMeters ?? fallback.poorAccuracyThresholdMeters)),
      acquisitionTimeoutSeconds: Number(row.acquisitionTimeoutSeconds ?? fallback.acquisitionTimeoutSeconds),
      maxLocationAgeSeconds: Number(row.maxLocationAgeSeconds ?? fallback.maxLocationAgeSeconds),
      geofenceRadiusMeters: Number(row.geofenceRadiusMeters ?? fallback.geofenceRadiusMeters),
      siteVerificationRequired: Boolean(row.siteVerificationRequired),
      boundaryUncertaintyPolicy: allowedValue(row.boundaryUncertaintyPolicy, ['accept', 'review', 'reject'] as const, fallback.boundaryUncertaintyPolicy),
      exceptionWorkflowEnabled: Boolean(row.exceptionWorkflowEnabled),
      mockLocationPolicy: allowedValue(row.mockLocationPolicy, ['audit', 'review', 'block'] as const, fallback.mockLocationPolicy),
      legacyCompatibilityPolicy: allowedValue(row.legacyCompatibilityPolicy, ['accept', 'monitor', 'block'] as const, fallback.legacyCompatibilityPolicy),
      minimumSupportedAppVersion: typeof row.minimumSupportedAppVersion === 'string' ? row.minimumSupportedAppVersion : null,
      policyVersion: Number(row.policyVersion ?? 1),
      source: 'database',
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2021', 'P2022'].includes(error.code)) return fallback;
    throw error;
  }
}

export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthKm = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return earthKm * 2 * Math.asin(Math.sqrt(h)) * 1000;
}

function result(
  policy: AttendanceLocationPolicy,
  site: { latitude: number | null; longitude: number | null },
  values: Omit<LocationValidationResult, 'radiusMeters' | 'siteLatitude' | 'siteLongitude' | 'policyVersion'>,
): LocationValidationResult {
  return {
    ...values,
    radiusMeters: policy.geofenceRadiusMeters,
    siteLatitude: site.latitude,
    siteLongitude: site.longitude,
    policyVersion: policy.policyVersion,
  };
}

export function validateAttendanceLocation(params: {
  evidence: AttendanceLocationEvidence;
  policy: AttendanceLocationPolicy;
  site: {
    latitude?: unknown;
    longitude?: unknown;
    locationVerificationStatus?: string | null;
  } | null | undefined;
  now?: Date;
}): LocationValidationResult {
  const { evidence, policy } = params;
  const now = params.now ?? new Date();
  const siteLatitude = params.site?.latitude == null ? null : Number(params.site.latitude);
  const siteLongitude = params.site?.longitude == null ? null : Number(params.site.longitude);
  const site = { latitude: siteLatitude, longitude: siteLongitude };
  const fail = (code: LocationValidationCode, reason: string, status: 'review_required' | 'rejected' = 'review_required', distance: number | null = null, min: number | null = null, max: number | null = null, reviewAvailable = policy.exceptionWorkflowEnabled) => result(policy, site, {
    ok: false, code, reason, status, reviewAvailable,
    distanceMeters: distance, uncertaintyMinMeters: min, uncertaintyMaxMeters: max,
  });

  if (siteLatitude == null || siteLongitude == null || !Number.isFinite(siteLatitude) || !Number.isFinite(siteLongitude)
    || Math.abs(siteLatitude) > 90 || Math.abs(siteLongitude) > 180) {
    return fail('SITE_LOCATION_UNVERIFIED', 'Assigned job site does not have valid map coordinates. Request attendance review.', 'review_required');
  }
  if (policy.siteVerificationRequired && params.site?.locationVerificationStatus !== 'verified') {
    return fail('SITE_LOCATION_UNVERIFIED', 'The assigned work-site position has not been verified. Request attendance review.', 'review_required');
  }

  const latitude = evidence.latitude;
  const longitude = evidence.longitude;
  if (latitude == null || longitude == null || !Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    return fail('LOCATION_INVALID', 'A valid device location was not captured. Retry location or request attendance review.');
  }

  const isV2 = evidence.contractVersion === 'v2';
  if (!isV2 && policy.legacyCompatibilityPolicy === 'block') {
    return fail('LOCATION_METADATA_MISSING', 'Update the Granvia application to submit verified attendance location metadata.', 'rejected');
  }
  if (isV2 && policy.preciseLocationRequired && evidence.permissionPrecision === 'approximate') {
    return fail('PRECISE_LOCATION_REQUIRED', 'Precise Location is required. Enable Precise Location in device settings and retry.', 'rejected');
  }
  if (isV2 && evidence.mocked === true && policy.mockLocationPolicy !== 'audit') {
    return fail('LOCATION_MOCK_DETECTED', 'The device reported a simulated location. Attendance requires employer review.', policy.mockLocationPolicy === 'block' ? 'rejected' : 'review_required');
  }

  if (isV2 && policy.accuracyValidationEnabled) {
    if (evidence.accuracyMeters == null || !Number.isFinite(evidence.accuracyMeters) || evidence.accuracyMeters < 0) {
      return fail('LOCATION_METADATA_MISSING', 'GPS accuracy was unavailable. Retry location or request attendance review.');
    }
    if (!evidence.acquiredAt || Number.isNaN(evidence.acquiredAt.getTime())) {
      return fail('LOCATION_METADATA_MISSING', 'The location acquisition time was unavailable. Retry location.');
    }
    const ageMs = now.getTime() - evidence.acquiredAt.getTime();
    if (ageMs < -10_000 || ageMs > policy.maxLocationAgeSeconds * 1000) {
      return fail('LOCATION_STALE', 'The captured location is stale or has an invalid timestamp. Retry location.');
    }
    if (evidence.accuracyMeters > policy.poorAccuracyThresholdMeters) {
      return fail('LOCATION_REVIEW_REQUIRED', `GPS accuracy is ${Math.round(evidence.accuracyMeters)} m and is too weak for normal attendance. Retry in an open area or request attendance review.`);
    }
    if (evidence.accuracyMeters > policy.maxAcceptedAccuracyMeters) {
      return fail('LOCATION_ACCURACY_INSUFFICIENT', `GPS accuracy is ${Math.round(evidence.accuracyMeters)} m; ${policy.maxAcceptedAccuracyMeters} m or better is required. Retry location for a better reading.`, 'rejected', null, null, null, false);
    }
  }

  const distance = distanceMeters({ lat: latitude, lng: longitude }, { lat: siteLatitude, lng: siteLongitude });
  const accuracy = isV2 && evidence.accuracyMeters != null && Number.isFinite(evidence.accuracyMeters)
    ? Math.max(0, evidence.accuracyMeters)
    : 0;
  const uncertaintyMin = Math.max(0, distance - accuracy);
  const uncertaintyMax = distance + accuracy;

  if (uncertaintyMin > policy.geofenceRadiusMeters) {
    return fail('LOCATION_OUTSIDE_GEOFENCE', `You are outside the assigned work-site area. Device location is approximately ${Math.round(distance)} m from the site; allowed radius is ${policy.geofenceRadiusMeters} m.`, 'review_required', distance, uncertaintyMin, uncertaintyMax);
  }
  if (uncertaintyMax > policy.geofenceRadiusMeters) {
    if (policy.boundaryUncertaintyPolicy !== 'accept') {
      return fail('LOCATION_BOUNDARY_UNCERTAIN', 'GPS uncertainty overlaps the work-site boundary. Retry for a more accurate reading or request attendance review.', policy.boundaryUncertaintyPolicy === 'reject' ? 'rejected' : 'review_required', distance, uncertaintyMin, uncertaintyMax);
    }
  }

  const legacy = !isV2;
  return result(policy, site, {
    ok: true,
    code: legacy ? 'LOCATION_LEGACY_ACCEPTED' : 'LOCATION_VERIFIED',
    status: legacy ? 'legacy_accepted' : 'verified',
    reason: null,
    reviewAvailable: false,
    distanceMeters: distance,
    uncertaintyMinMeters: uncertaintyMin,
    uncertaintyMaxMeters: uncertaintyMax,
  });
}
