import type { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma';
import { ATTENDANCE_LOCATION_SETTING_ID, getAttendanceLocationPolicy } from '../services/attendanceLocationPolicy';
import { snakeKeys } from '../utils/serialize';

const settingsSchema = z.object({
  accuracy_validation_enabled: z.boolean(),
  precise_location_required: z.boolean(),
  max_accepted_accuracy_meters: z.coerce.number().int().min(5).max(500),
  poor_accuracy_threshold_meters: z.coerce.number().int().min(10).max(2000),
  acquisition_timeout_seconds: z.coerce.number().int().min(5).max(120),
  max_location_age_seconds: z.coerce.number().int().min(5).max(300),
  geofence_radius_meters: z.coerce.number().int().min(25).max(5000),
  site_verification_required: z.boolean(),
  boundary_uncertainty_policy: z.enum(['accept', 'review', 'reject']),
  exception_workflow_enabled: z.boolean(),
  mock_location_policy: z.enum(['audit', 'review', 'block']),
  legacy_compatibility_policy: z.enum(['accept', 'monitor', 'block']),
  minimum_supported_app_version: z.string().trim().max(30).nullish(),
}).strict().superRefine((value, context) => {
  if (value.poor_accuracy_threshold_meters < value.max_accepted_accuracy_meters) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['poor_accuracy_threshold_meters'], message: 'Poor accuracy threshold must be at least the maximum accepted accuracy.' });
  }
});

function ipAddress(req: Request) {
  const forwarded = req.headers['x-forwarded-for'];
  return (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0])?.trim() || req.ip || null;
}

export async function show(_req: Request, res: Response) {
  res.setHeader('Cache-Control', 'no-store');
  return res.json(snakeKeys(await getAttendanceLocationPolicy()));
}

export async function update(req: Request, res: Response) {
  const data = settingsSchema.parse(req.body);
  const previous = await prisma.attendanceLocationSetting.findUnique({ where: { id: ATTENDANCE_LOCATION_SETTING_ID } });
  const actorId = req.managedCompanyActorId ?? req.user!.id;
  const next = await prisma.$transaction(async (tx) => {
    const row = await tx.attendanceLocationSetting.upsert({
      where: { id: ATTENDANCE_LOCATION_SETTING_ID },
      create: {
        id: ATTENDANCE_LOCATION_SETTING_ID,
        accuracyValidationEnabled: data.accuracy_validation_enabled,
        preciseLocationRequired: data.precise_location_required,
        maxAcceptedAccuracyMeters: data.max_accepted_accuracy_meters,
        poorAccuracyThresholdMeters: data.poor_accuracy_threshold_meters,
        acquisitionTimeoutSeconds: data.acquisition_timeout_seconds,
        maxLocationAgeSeconds: data.max_location_age_seconds,
        geofenceRadiusMeters: data.geofence_radius_meters,
        siteVerificationRequired: data.site_verification_required,
        boundaryUncertaintyPolicy: data.boundary_uncertainty_policy,
        exceptionWorkflowEnabled: data.exception_workflow_enabled,
        mockLocationPolicy: data.mock_location_policy,
        legacyCompatibilityPolicy: data.legacy_compatibility_policy,
        minimumSupportedAppVersion: data.minimum_supported_app_version?.trim() || null,
        updatedBy: actorId,
      },
      update: {
        accuracyValidationEnabled: data.accuracy_validation_enabled,
        preciseLocationRequired: data.precise_location_required,
        maxAcceptedAccuracyMeters: data.max_accepted_accuracy_meters,
        poorAccuracyThresholdMeters: data.poor_accuracy_threshold_meters,
        acquisitionTimeoutSeconds: data.acquisition_timeout_seconds,
        maxLocationAgeSeconds: data.max_location_age_seconds,
        geofenceRadiusMeters: data.geofence_radius_meters,
        siteVerificationRequired: data.site_verification_required,
        boundaryUncertaintyPolicy: data.boundary_uncertainty_policy,
        exceptionWorkflowEnabled: data.exception_workflow_enabled,
        mockLocationPolicy: data.mock_location_policy,
        legacyCompatibilityPolicy: data.legacy_compatibility_policy,
        minimumSupportedAppVersion: data.minimum_supported_app_version?.trim() || null,
        policyVersion: { increment: 1 },
        updatedBy: actorId,
      },
    });
    await tx.attendanceLocationSettingAudit.create({
      data: {
        actorUserId: actorId,
        actorRole: req.managedCompanyActorId ? 'admin_employee' : req.user!.role,
        previousValues: previous ? JSON.stringify(previous) : null,
        updatedValues: JSON.stringify(row),
        ipAddress: ipAddress(req),
      },
    });
    return row;
  });
  res.setHeader('Cache-Control', 'no-store');
  return res.json(snakeKeys({ ...next, source: 'database' }));
}

export async function audits(_req: Request, res: Response) {
  res.setHeader('Cache-Control', 'no-store');
  const rows = await prisma.attendanceLocationSettingAudit.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
  return res.json(snakeKeys(rows));
}
