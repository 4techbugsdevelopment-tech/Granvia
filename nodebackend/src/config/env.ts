import dotenv from 'dotenv';

dotenv.config();

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const port = Number(process.env.PORT ?? 8000);
const liveApiUrl = 'https://aip.granvia.llc';
const liveFrontendUrl = 'https://granvia.llc';
const appUrl = process.env.APP_URL ?? liveApiUrl;
const publicApiUrl = process.env.PUBLIC_API_URL
  ?? process.env.API_PUBLIC_URL
  ?? appUrl;
const enabled = (value: string | undefined, defaultValue = false) =>
  value == null ? defaultValue : /^(1|true|yes|on)$/i.test(value.trim());
const boundedInteger = (value: string | undefined, fallback: number, min: number, max: number) => {
  const parsed = Number(value ?? fallback);
  return Number.isInteger(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
};
const masterOtpEnabled = enabled(process.env.AUTH_MASTER_OTP_ENABLED);
const masterOtpCode = process.env.AUTH_MASTER_OTP?.trim() ?? '';
if (masterOtpEnabled && !/^\d{6}$/.test(masterOtpCode)) {
  throw new Error('AUTH_MASTER_OTP must be exactly six digits when AUTH_MASTER_OTP_ENABLED is true.');
}

export const env = {
  port,
  databaseUrl: required('DATABASE_URL'),
  appUrl,
  publicApiUrl,
  fileSigningSecret: process.env.FILE_SIGNING_SECRET ?? 'granvia-dev-file-secret',
  frontendUrl: process.env.FRONTEND_URL ?? liveFrontendUrl,
  corsOrigins: (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  tokenExpiryDays: Number(process.env.TOKEN_EXPIRY_DAYS ?? 0),
  // Global attendance switch. Keep enforcement on by default so a missing or
  // misspelled production variable never silently disables location capture.
  locationCaptureEnabled: enabled(process.env.LOCATION_CAPTURE_ENABLED, true),
  attendanceGeofenceRadiusMeters: Math.max(25, Number(process.env.ATTENDANCE_GEOFENCE_RADIUS_METERS ?? 250)),
  attendanceLocationPolicy: {
    accuracyValidationEnabled: enabled(process.env.ATTENDANCE_GPS_ACCURACY_VALIDATION_ENABLED, false),
    preciseLocationRequired: enabled(process.env.ATTENDANCE_PRECISE_LOCATION_REQUIRED, false),
    maxAcceptedAccuracyMeters: boundedInteger(process.env.ATTENDANCE_MAX_ACCEPTED_ACCURACY_METERS, 50, 5, 500),
    poorAccuracyThresholdMeters: boundedInteger(process.env.ATTENDANCE_POOR_ACCURACY_THRESHOLD_METERS, 100, 10, 2_000),
    acquisitionTimeoutSeconds: boundedInteger(process.env.ATTENDANCE_GPS_ACQUISITION_TIMEOUT_SECONDS, 30, 5, 120),
    maxLocationAgeSeconds: boundedInteger(process.env.ATTENDANCE_MAX_LOCATION_AGE_SECONDS, 30, 5, 300),
    siteVerificationRequired: enabled(process.env.ATTENDANCE_SITE_VERIFICATION_REQUIRED, false),
    boundaryUncertaintyPolicy: (process.env.ATTENDANCE_BOUNDARY_UNCERTAINTY_POLICY ?? 'review').trim().toLowerCase(),
    exceptionWorkflowEnabled: enabled(process.env.ATTENDANCE_EXCEPTION_WORKFLOW_ENABLED, true),
    mockLocationPolicy: (process.env.ATTENDANCE_MOCK_LOCATION_POLICY ?? 'review').trim().toLowerCase(),
    legacyCompatibilityPolicy: (process.env.ATTENDANCE_LEGACY_COMPATIBILITY_POLICY ?? 'monitor').trim().toLowerCase(),
    minimumSupportedAppVersion: process.env.ATTENDANCE_MINIMUM_SUPPORTED_APP_VERSION?.trim() || null,
  },
  googleMapsApiKey: process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || process.env.GOOGLE_MAPS_API_KEY?.trim() || '',
  // Opt-in (default OFF): login requires a second-factor email OTP before a
  // token is issued. Enable only once the two-step UI is wired in every portal.
  loginOtpEnabled: enabled(process.env.AUTH_LOGIN_2FA),
  // Opt-in (default OFF): users must verify their email (OTP) before login.
  // Enable (AUTH_ENFORCE_EMAIL_VERIFICATION=true) once the verify-code screen
  // is wired — otherwise new registrants get a code with nowhere to enter it.
  enforceEmailVerification: enabled(process.env.AUTH_ENFORCE_EMAIL_VERIFICATION),
  masterOtp: {
    enabled: masterOtpEnabled,
    code: masterOtpCode,
  },
  // Opt-in (default OFF): automated/self-service Aadhaar verification (SurePass
  // sandbox + email-OTP self-verify). While OFF, Aadhaar is declared manually by
  // admins/employers. Turn on when the real Aadhaar API is integrated.
  aadhaarApiEnabled: enabled(process.env.AADHAAR_API_ENABLED),
  surepass: {
    baseUrl: (process.env.SUREPASS_BASE_URL ?? 'https://sandbox.surepass.app').replace(/\/+$/, ''),
    bearerToken: process.env.SUREPASS_BEARER_TOKEN?.trim() ?? '',
    timeoutMs: Number(process.env.SUREPASS_TIMEOUT_MS ?? 15_000),
  },
  sms: {
    enabled: enabled(process.env.SMS_ENABLED),
    provider: (process.env.SMS_PROVIDER ?? 'mock').trim().toLowerCase(),
    registrationOtpEnabled: enabled(process.env.SMS_REGISTRATION_OTP_ENABLED),
    mockExposeOtp: enabled(process.env.SMS_MOCK_EXPOSE_OTP),
    hashSecret: process.env.SMS_OTP_HASH_SECRET?.trim() ?? '',
    otpTtlSeconds: boundedInteger(process.env.SMS_OTP_TTL_SECONDS, 300, 60, 900),
    grantTtlSeconds: boundedInteger(process.env.SMS_OTP_GRANT_TTL_SECONDS, 600, 60, 1800),
    resendCooldownSeconds: boundedInteger(process.env.SMS_OTP_RESEND_COOLDOWN_SECONDS, 60, 15, 300),
    maxAttempts: boundedInteger(process.env.SMS_OTP_MAX_ATTEMPTS, 5, 1, 10),
    maxSendsPerHour: boundedInteger(process.env.SMS_OTP_MAX_SENDS_PER_HOUR, 5, 1, 20),
    maxRequestsPerIpPerHour: boundedInteger(process.env.SMS_OTP_MAX_REQUESTS_PER_IP_PER_HOUR, 20, 1, 200),
    maxVerifyRequestsPerIpPer15Minutes: boundedInteger(process.env.SMS_OTP_MAX_VERIFY_REQUESTS_PER_IP_PER_15_MIN, 30, 1, 300),
    timeoutMs: boundedInteger(process.env.SMS_TIMEOUT_MS, 10_000, 1_000, 30_000),
    maxRetries: boundedInteger(process.env.SMS_MAX_RETRIES, 2, 0, 3),
    retryBaseDelayMs: boundedInteger(process.env.SMS_RETRY_BASE_DELAY_MS, 250, 50, 2_000),
    registrationOtpTemplate: process.env.SMS_TEMPLATE_REGISTRATION_OTP?.trim()
      || 'Your Granvia verification code is {{otp}}. It expires in {{ttl_minutes}} minutes.',
    powerText: {
      baseUrl: (process.env.POWERTEXT_BASE_URL ?? '').trim().replace(/\/+$/, ''),
      sendPath: process.env.POWERTEXT_SEND_PATH?.trim() ?? '',
      httpMethod: (process.env.POWERTEXT_HTTP_METHOD ?? 'POST').trim().toUpperCase(),
      authKey: process.env.POWERTEXT_AUTH_KEY?.trim() ?? '',
      senderId: process.env.POWERTEXT_SENDER_ID?.trim() ?? '',
      routeId: process.env.POWERTEXT_ROUTE_ID?.trim() ?? '',
      dltEntityId: process.env.POWERTEXT_DLT_ENTITY_ID?.trim() ?? '',
      otpTemplateId: process.env.POWERTEXT_OTP_TEMPLATE_ID?.trim() ?? '',
    },
  },
  esign: {
    provider: (process.env.ESIGN_PROVIDER ?? 'unconfigured').trim().toLowerCase(),
    sandboxMode: /^(1|true|yes|on)$/i.test(process.env.ESIGN_SANDBOX_MODE ?? ''),
    agreementVersion: process.env.ESIGN_AGREEMENT_VERSION ?? 'AP-2026-V1',
    templateVersion: process.env.ESIGN_TEMPLATE_VERSION ?? 'AP-TEMPLATE-2026-V1',
    callbackUrl: process.env.ESIGN_CALLBACK_URL ?? `${appUrl}/api/esign/callback`,
    returnUrl: process.env.ESIGN_RETURN_URL ?? `${process.env.FRONTEND_URL ?? liveFrontendUrl}/universal-app/associate?esign_return=1`,
    requiredDocumentTypes: (process.env.ESIGN_REQUIRED_DOCUMENT_TYPES ?? 'id_proof,bank_proof')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
  },
};
