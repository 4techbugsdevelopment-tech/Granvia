import { Router } from 'express';
import multer from 'multer';
import { asyncHandler } from '../utils/http';
import { requireAuth } from '../middleware/auth';
import * as job from '../controllers/jobController';
import * as profile from '../controllers/profileController';
import * as notification from '../controllers/notificationController';
import * as support from '../controllers/supportTicketController';
import * as roles from '../controllers/roleController';
import * as associateTypes from '../controllers/associateTypeController';
import * as locationMaster from '../controllers/locationMasterController';
import { env } from '../config/env';
import * as hiringDocument from '../controllers/hiringDocumentController';
import { getAttendanceLocationPolicy } from '../services/attendanceLocationPolicy';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

const router = Router();

// mirrors routes/api/shared.php

// Public.
router.get('/jobs', asyncHandler(job.active));
router.get('/associate-types', asyncHandler(associateTypes.active));
router.get('/location-master/states', asyncHandler(locationMaster.activeStates));
router.get('/location-master/cities', asyncHandler(locationMaster.activeCities));
router.get('/config/public', asyncHandler(async (_req, res) => {
  const policy = await getAttendanceLocationPolicy();
  res.set('Cache-Control', 'no-store');
  return res.json({
    location_capture_enabled: env.locationCaptureEnabled,
    attendance_geofence_radius_meters: policy.geofenceRadiusMeters,
    attendance_location_policy: {
      accuracy_validation_enabled: policy.accuracyValidationEnabled,
      precise_location_required: policy.preciseLocationRequired,
      max_accepted_accuracy_meters: policy.maxAcceptedAccuracyMeters,
      poor_accuracy_threshold_meters: policy.poorAccuracyThresholdMeters,
      acquisition_timeout_seconds: policy.acquisitionTimeoutSeconds,
      max_location_age_seconds: policy.maxLocationAgeSeconds,
      site_verification_required: policy.siteVerificationRequired,
      boundary_uncertainty_policy: policy.boundaryUncertaintyPolicy,
      exception_workflow_enabled: policy.exceptionWorkflowEnabled,
      mock_location_policy: policy.mockLocationPolicy,
      legacy_compatibility_policy: policy.legacyCompatibilityPolicy,
      minimum_supported_app_version: policy.minimumSupportedAppVersion,
      policy_version: policy.policyVersion,
    },
    google_maps_api_key: env.googleMapsApiKey,
  });
}));

// Any authenticated role, under /me.
router.use('/me', requireAuth);

router.get('/me/profile', asyncHandler(profile.show));
router.patch('/me/profile', asyncHandler(profile.update));
router.post('/me/avatar', upload.single('file'), asyncHandler(profile.uploadAvatar));
router.get('/me/employer-profile', asyncHandler(profile.showEmployerProfile));
router.patch('/me/employer-profile', asyncHandler(profile.updateEmployerProfile));
router.get('/me/guard-profile', asyncHandler(profile.showGuardProfile));
router.patch('/me/guard-profile', asyncHandler(profile.updateGuardProfile));
router.get('/me/roles', asyncHandler(roles.active));

router.get('/me/notifications', asyncHandler(notification.index));
router.patch('/me/notifications/:notification/read', asyncHandler(notification.markRead));
router.get('/me/notifications/:notification/destination', asyncHandler(notification.destination));
router.get('/me/documents/:document', asyncHandler(hiringDocument.download));

router.get('/me/support-tickets', asyncHandler(support.index));
router.post('/me/support-tickets', asyncHandler(support.store));

export default router;
