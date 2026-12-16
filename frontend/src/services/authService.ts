import { apiClient, getStoredToken, setStoredToken } from '../lib/apiClient';
import { notifyAuthChange } from '../lib/authBus';
import { exitAdminEmployerAccess, getAdminEmployerId } from '../lib/adminEmployerAccess';
import { exitAdminAssociateAccess, getAdminAssociateId } from '../lib/adminAssociateAccess';
import { EmployerProfileRow, GuardProfileRow, ProfileRow, UserRole } from '../lib/apiTypes';

export type AppSession = {
  profile: ProfileRow;
  employerProfile: EmployerProfileRow | null;
  guardProfile: GuardProfileRow | null;
};

export type EmployerRegistrationInput = {
  contactPersonName: string;
  mobile: string;
  email: string;
  password: string;
  city: string;
  state: string;
  pincode: string;
  companyName?: string;
  businessType?: string;
  companyAddress?: string;
  gstNumber?: string;
  panNumber?: string;
  website?: string;
  registrationSessionId?: string;
  mobileVerificationGrant?: string;
};

export type GuardRegistrationInput = {
  fullName: string;
  mobile: string;
  email: string;
  password: string;
  profileType: string;
  city?: string;
  state?: string;
  pincode?: string;
  registrationSessionId?: string;
  mobileVerificationGrant?: string;
};

function toAppSession(data: {
  user: ProfileRow;
  employer_profile: EmployerProfileRow | null;
  guard_profile: GuardProfileRow | null;
}): AppSession {
  return {
    profile: data.user,
    employerProfile: data.employer_profile,
    guardProfile: data.guard_profile,
  };
}

export async function getCurrentAppSession(): Promise<AppSession | null> {
  try {
    const { data } = await apiClient.get('/auth/me');
    return toAppSession(data);
  } catch {
    return null;
  }
}

/** Thrown by signIn/signInWithRole when the account requires a login OTP (2FA). */
export class LoginOtpRequiredError extends Error {
  email: string;
  devOtp?: string;
  constructor(email: string, devOtp?: string) {
    super('A verification code is required to complete sign-in.');
    this.name = 'LoginOtpRequiredError';
    this.email = email;
    this.devOtp = devOtp;
  }
}

export async function signInWithRole(email: string, password: string, role: UserRole): Promise<AppSession> {
  const { data } = await apiClient.post('/auth/login', {
    email: email.trim().toLowerCase(),
    password,
    role,
  });

  if (data.requires_otp) throw new LoginOtpRequiredError(data.email ?? email, data.dev_otp);

  setStoredToken(data.token);
  notifyAuthChange();

  return toAppSession(data);
}

/**
 * Role-agnostic sign-in used by the universal mobile app. The backend returns
 * the account's own role, which the caller uses to pick the right shell.
 */
export async function signIn(email: string, password: string): Promise<AppSession> {
  const { data } = await apiClient.post('/auth/login', {
    email: email.trim().toLowerCase(),
    password,
  });

  if (data.requires_otp) throw new LoginOtpRequiredError(data.email ?? email, data.dev_otp);

  setStoredToken(data.token);
  notifyAuthChange();

  return toAppSession(data);
}

/** Completes a 2FA login: verifies the emailed code and stores the session token. */
export async function verifyLoginOtp(email: string, otp: string, role?: UserRole): Promise<AppSession> {
  const { data } = await apiClient.post('/auth/login/verify-otp', {
    email: email.trim().toLowerCase(),
    otp: otp.trim(),
    ...(role ? { role } : {}),
  });

  setStoredToken(data.token);
  notifyAuthChange();

  return toAppSession(data);
}

export async function registerEmployer(input: EmployerRegistrationInput) {
  const { data } = await apiClient.post('/auth/register/employer', {
    contact_person_name: input.contactPersonName.trim(),
    mobile: input.mobile.trim(),
    email: input.email.trim().toLowerCase(),
    password: input.password,
    city: input.city.trim(),
    state: input.state.trim(),
    pincode: input.pincode.trim(),
    company_name: input.companyName?.trim() || undefined,
    business_type: input.businessType?.trim() || undefined,
    company_address: input.companyAddress?.trim() || undefined,
    gst_number: input.gstNumber?.trim().toUpperCase() || undefined,
    pan_number: input.panNumber?.trim().toUpperCase() || undefined,
    website: input.website?.trim() || undefined,
    registration_session_id: input.registrationSessionId,
    mobile_verification_grant: input.mobileVerificationGrant,
  });

  return data;
}

export async function registerGuard(input: GuardRegistrationInput) {
  const { data } = await apiClient.post('/auth/register/guard', {
    full_name: input.fullName.trim(),
    mobile: input.mobile.trim(),
    email: input.email.trim().toLowerCase(),
    password: input.password,
    profile_type: input.profileType,
    city: input.city?.trim() || undefined,
    state: input.state?.trim() || undefined,
    pincode: input.pincode?.trim() || undefined,
    registration_session_id: input.registrationSessionId,
    mobile_verification_grant: input.mobileVerificationGrant,
  });

  return data;
}

export type RegistrationMobileOtpConfig = {
  enabled: boolean;
  otp_expires_in: number;
  resend_cooldown: number;
};

export async function getRegistrationMobileOtpConfig() {
  const { data } = await apiClient.get('/auth/registration/mobile-otp/config');
  return data as RegistrationMobileOtpConfig;
}

export async function requestRegistrationMobileOtp(mobile: string, registrationSessionId?: string) {
  const { data } = await apiClient.post('/auth/registration/mobile-otp/request', {
    mobile: mobile.trim(),
    registration_session_id: registrationSessionId,
  });
  return data as {
    message: string;
    registration_session_id: string;
    masked_mobile: string;
    expires_in: number;
    resend_after: number;
    dev_otp?: string;
  };
}

export async function verifyRegistrationMobileOtp(input: { mobile: string; registrationSessionId: string; otp: string }) {
  const { data } = await apiClient.post('/auth/registration/mobile-otp/verify', {
    mobile: input.mobile.trim(),
    registration_session_id: input.registrationSessionId,
    otp: input.otp.trim(),
  });
  return data as {
    message: string;
    mobile_verification_grant: string;
    grant_expires_in: number;
  };
}

export async function resendEmailVerification(email: string) {
  await apiClient.post('/auth/email/verification-notification', { email: email.trim().toLowerCase() });
}

// ── Email OTP: signup verification ────────────────────────────────────────────

/** Activates an account using the 6-digit signup code sent by email. */
export async function verifyEmailOtp(email: string, otp: string) {
  const { data } = await apiClient.post('/auth/email/verify-otp', {
    email: email.trim().toLowerCase(),
    otp: otp.trim(),
  });
  return data as { message: string };
}

/** Reissues the signup verification code. Returns dev_otp in dev (no SMTP). */
export async function resendEmailOtp(email: string) {
  const { data } = await apiClient.post('/auth/email/resend-otp', { email: email.trim().toLowerCase() });
  return data as { message: string; dev_otp?: string };
}

// ── Email OTP: password reset ─────────────────────────────────────────────────

/** Sends a password-reset code to the email. Returns dev_otp in dev (no SMTP). */
export async function requestPasswordOtp(email: string) {
  const { data } = await apiClient.post('/auth/password/request-otp', { email: email.trim().toLowerCase() });
  return data as { message: string; dev_otp?: string };
}

/** Forgot-password is an explicit return to unauthenticated state. */
export function clearLocalSessionForPasswordReset() {
  if (getAdminEmployerId()) exitAdminEmployerAccess();
  if (getAdminAssociateId()) exitAdminAssociateAccess();
  setStoredToken(null);
  notifyAuthChange();
}

/** Verifies the reset code and sets a new password. */
export async function resetPassword(email: string, otp: string, password: string) {
  const { data } = await apiClient.post('/auth/password/reset', {
    email: email.trim().toLowerCase(),
    otp: otp.trim(),
    password,
  });
  // The API revokes every server token. Clear the WebView/browser copy and
  // cached AuthContext immediately so reopening cannot restore the old user.
  clearLocalSessionForPasswordReset();
  return data as { message: string };
}

export async function signOut() {
  if (getAdminEmployerId()) { exitAdminEmployerAccess(); return; }
  if (getAdminAssociateId()) { exitAdminAssociateAccess(); return; }
  const token = getStoredToken();
  try {
    await apiClient.post('/auth/logout', undefined, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
  } catch {
    // Token may already be invalid/expired — clearing it locally is enough.
  }
  setStoredToken(null);
  notifyAuthChange();
}
