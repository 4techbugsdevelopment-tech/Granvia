import { Request, Router } from 'express';
import { asyncHandler } from '../utils/http';
import { requireAuth } from '../middleware/auth';
import * as auth from '../controllers/authController';
import * as registrationSms from '../controllers/registrationSmsController';
import { simpleRateLimit } from '../middleware/simpleRateLimit';
import { env } from '../config/env';

const router = Router();

const authAttemptKey = (prefix: string) => (req: Request) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase().slice(0, 255);
  return `${prefix}:${req.ip}:${email}`;
};
const authIpKey = (prefix: string) => (req: Request) => `${prefix}:${req.ip}`;

// mirrors routes/api/auth.php
router.post('/auth/register/employer', simpleRateLimit({ windowMs: 60 * 60 * 1000, max: 10, key: authIpKey('register-employer') }), asyncHandler(auth.registerEmployer));
router.post('/auth/register/guard', simpleRateLimit({ windowMs: 60 * 60 * 1000, max: 10, key: authIpKey('register-guard') }), asyncHandler(auth.registerGuard));
router.get('/auth/registration/mobile-otp/config', asyncHandler(registrationSms.registrationOtpConfig));
router.post(
  '/auth/registration/mobile-otp/request',
  simpleRateLimit({
    windowMs: 60 * 60 * 1000,
    max: env.sms.maxRequestsPerIpPerHour,
    key: (req) => `registration-sms-request:${req.ip}`,
  }),
  asyncHandler(registrationSms.requestRegistrationOtp),
);
router.post(
  '/auth/registration/mobile-otp/verify',
  simpleRateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.sms.maxVerifyRequestsPerIpPer15Minutes,
    key: (req) => `registration-sms-verify:${req.ip}`,
  }),
  asyncHandler(registrationSms.verifyRegistrationOtp),
);
router.post('/auth/login', simpleRateLimit({ windowMs: 15 * 60 * 1000, max: 50, key: authIpKey('login-ip') }), simpleRateLimit({ windowMs: 15 * 60 * 1000, max: 10, key: authAttemptKey('login') }), asyncHandler(auth.login));
router.post('/auth/login/verify-otp', simpleRateLimit({ windowMs: 15 * 60 * 1000, max: 30, key: authIpKey('login-otp-ip') }), simpleRateLimit({ windowMs: 15 * 60 * 1000, max: 10, key: authAttemptKey('login-otp') }), asyncHandler(auth.loginVerifyOtp));
router.post('/auth/logout', asyncHandler(auth.logout));
router.get('/auth/me', requireAuth, asyncHandler(auth.me));
router.post('/auth/email/verification-notification', simpleRateLimit({ windowMs: 60 * 60 * 1000, max: 20, key: authIpKey('verification-notification-ip') }), simpleRateLimit({ windowMs: 60 * 60 * 1000, max: 5, key: authAttemptKey('verification-notification') }), asyncHandler(auth.resendVerification));
router.post('/auth/email/verify-otp', simpleRateLimit({ windowMs: 15 * 60 * 1000, max: 30, key: authIpKey('email-verify-ip') }), simpleRateLimit({ windowMs: 15 * 60 * 1000, max: 10, key: authAttemptKey('email-verify') }), asyncHandler(auth.verifyEmailOtp));
router.post('/auth/email/resend-otp', simpleRateLimit({ windowMs: 60 * 60 * 1000, max: 20, key: authIpKey('email-resend-ip') }), simpleRateLimit({ windowMs: 60 * 60 * 1000, max: 5, key: authAttemptKey('email-resend') }), asyncHandler(auth.resendEmailOtp));
router.post('/auth/password/request-otp', simpleRateLimit({ windowMs: 60 * 60 * 1000, max: 20, key: authIpKey('password-request-ip') }), simpleRateLimit({ windowMs: 60 * 60 * 1000, max: 5, key: authAttemptKey('password-request') }), asyncHandler(auth.requestPasswordOtp));
router.post('/auth/password/reset', simpleRateLimit({ windowMs: 15 * 60 * 1000, max: 30, key: authIpKey('password-reset-ip') }), simpleRateLimit({ windowMs: 15 * 60 * 1000, max: 10, key: authAttemptKey('password-reset') }), asyncHandler(auth.resetPassword));
router.post('/auth/test-email', asyncHandler(auth.testEmail));

// Signed verification link (top-level in auth routes, outside /auth).
router.get('/email/verify/:id/:hash', asyncHandler(auth.verifyEmail));

export default router;
