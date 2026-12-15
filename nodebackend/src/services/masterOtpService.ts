import crypto from 'crypto';
import { env } from '../config/env';

export function masterOtpMatches(candidate: string) {
  if (!env.masterOtp.enabled || !/^\d{6}$/.test(env.masterOtp.code) || !/^\d{6}$/.test(candidate)) return false;
  const supplied = Buffer.from(candidate);
  const expected = Buffer.from(env.masterOtp.code);
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

export function auditMasterOtpUse(input: {
  purpose: string;
  targetId?: string | null;
}) {
  console.warn('[master-otp-used]', JSON.stringify({
    purpose: input.purpose,
    target_id: input.targetId ?? null,
    occurred_at: new Date().toISOString(),
  }));
}
