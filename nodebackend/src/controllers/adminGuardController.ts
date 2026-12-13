import { Request, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { HttpError } from '../utils/http';
import { hashPassword } from '../utils/password';
import { serializeUserRow } from '../serializers/userSerializer';
import { snakeKeys } from '../utils/serialize';
import { deliverHiringDocumentsForVerifiedAssociate } from '../services/hiringDocumentDelivery';
import { assertActiveCityState } from './locationMasterController';
import { generateStrongPassword, guardDobSchema, humanNameSchema, indianMobileSchema, moneySchema, normalizedEmailSchema, strongPasswordSchema } from '../utils/validation';

// Port of App\Http\Controllers\Admin\GuardController.

const guardSchema = z.object({
  full_name: humanNameSchema('Full name'),
  email: normalizedEmailSchema,
  mobile: indianMobileSchema,
  password: strongPasswordSchema.nullish(),
  profile_type: z.string().min(1).nullish(),
  gender: z.string().nullish(),
  dob: guardDobSchema().nullish(),
  address: z.string().nullish(),
  city: z.string().nullish(),
  state: z.string().nullish(),
  pincode: z.string().regex(/^\d{6}$/, 'The pincode format is invalid.').nullish(),
  latitude: z.coerce.number().min(-90).max(90).nullish(),
  longitude: z.coerce.number().min(-180).max(180).nullish(),
  skills: z.array(z.string()).nullish(),
  languages: z.array(z.string()).nullish(),
  experience: z.string().nullish(),
  daily_rate: moneySchema('Daily rate').nullish(),
  hourly_rate: moneySchema('Hourly rate').nullish(),
  verification_status: z.enum(['pending', 'verified', 'rejected']).nullish(),
  account_status: z.enum(['active', 'inactive', 'blocked', 'pending']).nullish(),
});

async function resolveAssociateType(code: string | null | undefined) {
  const normalized = code?.trim();
  if (!normalized) throw new HttpError(422, 'Select a valid associate type.', { errors: { profile_type: ['Select a valid associate type.'] } });
  const row = await prisma.associateType.findFirst({ where: { code: normalized, status: 'active' } });
  if (!row) throw new HttpError(422, 'Select a valid associate type.', { errors: { profile_type: ['Select a valid associate type.'] } });
  return row;
}

async function assertUnique(email: string | undefined, mobile: string | undefined, ignoreId?: string) {
  if (email) {
    const e = await prisma.user.findFirst({ where: { email, NOT: ignoreId ? { id: ignoreId } : undefined } });
    if (e) throw new HttpError(422, 'The email has already been taken.', { errors: { email: ['The email has already been taken.'] } });
  }
  if (mobile) {
    const m = await prisma.user.findFirst({ where: { mobile, NOT: ignoreId ? { id: ignoreId } : undefined } });
    if (m) throw new HttpError(422, 'The mobile has already been taken.', { errors: { mobile: ['The mobile has already been taken.'] } });
  }
}

function guardProfileWrite(d: Partial<z.infer<typeof guardSchema>>) {
  const out: Record<string, unknown> = {};
  const pass = (k: keyof typeof d, col: string, json = false) => {
    if (d[k] !== undefined) out[col] = json && d[k] !== null ? JSON.stringify(d[k]) : d[k];
  };
  pass('full_name', 'fullName');
  pass('mobile', 'mobile');
  pass('gender', 'gender');
  pass('dob', 'dob');
  pass('address', 'address');
  pass('city', 'city');
  pass('state', 'state');
  pass('pincode', 'pincode');
  pass('latitude', 'latitude');
  pass('longitude', 'longitude');
  pass('skills', 'skills', true);
  pass('languages', 'languages', true);
  pass('experience', 'experience');
  pass('daily_rate', 'dailyRate');
  pass('hourly_rate', 'hourlyRate');
  pass('verification_status', 'verificationStatus');
  return out;
}

/** GET /admin/guards */
export async function index(req: Request, res: Response) {
  const search = req.query.search as string | undefined;
  const accountStatus = req.query.account_status as string | undefined;

  const guards = await prisma.user.findMany({
    where: {
      role: 'guard',
      isReviewAccount: false,
      ...(accountStatus ? { accountStatus } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search } },
              { email: { contains: search } },
              { mobile: { contains: search } },
              { guardProfile: { is: { employeeId: { contains: search } } } },
            ],
          }
        : {}),
    },
    include: { guardProfile: true },
    orderBy: { createdAt: 'desc' },
  });

  const typeCodes = [...new Set(guards.map((g) => g.profileType).filter(Boolean))] as string[];
  const associateTypes = typeCodes.length
    ? await prisma.associateType.findMany({ where: { code: { in: typeCodes } } })
    : [];
  const typeMap = new Map(associateTypes.map((row) => [row.code, row]));

  return res.json(guards.map((g) => {
    const out = serializeUserRow(g as unknown as Record<string, unknown>);
    out.associate_type = g.profileType ? snakeKeys(typeMap.get(g.profileType)) : null;
    return out;
  }));
}

/** POST /admin/guards */
export async function store(req: Request, res: Response) {
  const data = guardSchema.parse(req.body);
  await assertActiveCityState(data.city, data.state);
  await assertUnique(data.email, data.mobile ?? undefined);
  const associateType = await resolveAssociateType(data.profile_type);

  const tempPassword = data.password ?? generateStrongPassword();

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        fullName: data.full_name,
        email: data.email,
        mobile: data.mobile,
        password: await hashPassword(tempPassword),
        role: 'guard',
        profileType: associateType.code,
        accountStatus: data.account_status ?? 'active',
        emailVerifiedAt: new Date(),
      },
    });
    await tx.guardProfile.create({
      data: { userId: created.id, ...guardProfileWrite(data), verificationStatus: 'pending' } as never,
    });
    return created;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

  const withProfile = await prisma.user.findUnique({ where: { id: user.id }, include: { guardProfile: true } });
  const serialized = serializeUserRow(withProfile as unknown as Record<string, unknown>);
  serialized.associate_type = snakeKeys(associateType);
  return res.status(201).json({
    user: serialized,
    temporary_password: data.password ? null : tempPassword,
  });
}

/** PATCH /admin/guards/:guard */
export async function update(req: Request, res: Response) {
  const guard = await prisma.user.findUnique({ where: { id: req.params.guard } });
  if (!guard || guard.role !== 'guard') throw new HttpError(404, 'Not an associate account.');
  if (guard.isReviewAccount) throw new HttpError(403, 'Protected review accounts cannot be modified through normal administration.');

  const data = guardSchema.partial().parse(req.body);
  await assertActiveCityState(data.city, data.state);
  await assertUnique(data.email, data.mobile ?? undefined, guard.id);
  const associateType = data.profile_type !== undefined ? await resolveAssociateType(data.profile_type) : null;

  if (data.account_status === 'active' && guard.accountStatus !== 'blocked') {
    const onboardingAgreement = await prisma.associatePartnerAgreement.findFirst({ where: { associatePartnerId: guard.id, currentKey: guard.id } });
    if (onboardingAgreement && (onboardingAgreement.status !== 'SIGNED' || !onboardingAgreement.productionVerified)) {
      throw new HttpError(409, 'Associate activation requires a production-verified digital agreement.', {
        code: onboardingAgreement.status === 'SANDBOX_SIGNED' ? 'sandbox_signature_not_accepted' : 'agreement_signature_required',
      });
    }
  }

  await prisma.$transaction(async (tx) => {
    const userFields: Record<string, unknown> = {};
    if (data.full_name !== undefined) userFields.fullName = data.full_name;
    if (data.email !== undefined) userFields.email = data.email;
    if (data.mobile !== undefined) userFields.mobile = data.mobile;
    if (associateType) userFields.profileType = associateType.code;
    if (data.account_status !== undefined) userFields.accountStatus = data.account_status;
    if (Object.keys(userFields).length) {
      await tx.user.update({ where: { id: guard.id }, data: userFields });
    }

    const profileFields = guardProfileWrite(data);
    if (Object.keys(profileFields).length) {
      const existingProfile = await tx.guardProfile.findUnique({ where: { userId: guard.id }, select: { id: true } });
      if (existingProfile) {
        await tx.guardProfile.update({ where: { userId: guard.id }, data: profileFields as never });
      } else {
        await tx.guardProfile.create({ data: { userId: guard.id, ...profileFields } as never });
      }
    }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

  const fresh = await prisma.user.findUnique({ where: { id: guard.id }, include: { guardProfile: true } });
  if (data.verification_status === 'verified') {
    await deliverHiringDocumentsForVerifiedAssociate(guard.id);
  }
  const serialized = serializeUserRow(fresh as unknown as Record<string, unknown>);
  const freshType = fresh?.profileType
    ? await prisma.associateType.findFirst({ where: { code: fresh.profileType } })
    : null;
  serialized.associate_type = freshType ? snakeKeys(freshType) : null;
  return res.json(serialized);
}

/** POST /admin/guards/:guard/password-reset */
export async function resetPassword(req: Request, res: Response) {
  const guard = await prisma.user.findUnique({ where: { id: req.params.guard } });
  if (!guard || guard.role !== 'guard') throw new HttpError(404, 'Not an associate account.');
  if (guard.isReviewAccount) throw new HttpError(403, 'Protected review accounts cannot be modified through normal administration.');

  const tempPassword = generateStrongPassword();
  await prisma.$transaction([
    prisma.user.update({ where: { id: guard.id }, data: { password: await hashPassword(tempPassword) } }),
    prisma.personalAccessToken.deleteMany({ where: { tokenableId: guard.id } }),
  ]);

  return res.json({ message: 'Associate password reset successfully.', temporary_password: tempPassword });
}

/** DELETE /admin/guards/:guard */
export async function destroy(req: Request, res: Response) {
  const guard = await prisma.user.findUnique({ where: { id: req.params.guard } });
  if (!guard || guard.role !== 'guard') throw new HttpError(404, 'Not an associate account.');
  if (guard.isReviewAccount) throw new HttpError(403, 'Protected review accounts cannot be modified through normal administration.');

  const tickets = await prisma.supportTicket.findMany({ where: { userId: guard.id }, select: { id: true } });
  const ticketIds = tickets.map((ticket) => ticket.id);
  const wallets = await prisma.associateWallet.findMany({ where: { guardUserId: guard.id }, select: { id: true } });
  const walletIds = wallets.map((wallet) => wallet.id);

  // Preserve immutable employment, attendance, interview audit, agreement, and financial history.
  const [
    applicationCount,
    interviewCount,
    interviewAuditCount,
    offerCount,
    agreementCount,
    partnerAgreementCount,
    partnerAgreementAuditCount,
    attendanceCount,
    attendanceExceptionCount,
    attendanceAuditCount,
    paymentCount,
    payrollResultCount,
    payrollPaymentCount,
    withdrawalCount,
    walletTxCount,
    associateWalletTxCount,
  ] = await Promise.all([
    prisma.jobApplication.count({ where: { guardUserId: guard.id } }),
    prisma.interviewRequest.count({ where: { guardUserId: guard.id } }),
    prisma.interviewRequestAudit.count({ where: { interviewRequest: { guardUserId: guard.id } } }),
    prisma.jobOffer.count({ where: { guardUserId: guard.id } }),
    prisma.agreement.count({ where: { guardUserId: guard.id } }),
    prisma.associatePartnerAgreement.count({ where: { associatePartnerId: guard.id } }),
    prisma.associatePartnerAgreementAudit.count({ where: { associatePartnerId: guard.id } }),
    prisma.attendanceRecord.count({ where: { guardUserId: guard.id } }),
    prisma.attendanceExceptionRequest.count({ where: { guardUserId: guard.id } }),
    prisma.attendanceAuditEvent.count({ where: { guardUserId: guard.id } }),
    prisma.payment.count({ where: { guardUserId: guard.id } }),
    prisma.payrollResult.count({ where: { guardUserId: guard.id } }),
    prisma.payrollPayment.count({ where: { guardUserId: guard.id } }),
    prisma.withdrawalRequest.count({ where: { guardUserId: guard.id } }),
    prisma.walletTransaction.count({ where: { guardUserId: guard.id } }),
    walletIds.length
      ? prisma.associateWalletTransaction.count({ where: { walletId: { in: walletIds } } })
      : Promise.resolve(0),
  ]);

  const hasProtectedHistory =
    applicationCount > 0 ||
    interviewCount > 0 ||
    interviewAuditCount > 0 ||
    offerCount > 0 ||
    agreementCount > 0 ||
    partnerAgreementCount > 0 ||
    partnerAgreementAuditCount > 0 ||
    attendanceCount > 0 ||
    attendanceExceptionCount > 0 ||
    attendanceAuditCount > 0 ||
    paymentCount > 0 ||
    payrollResultCount > 0 ||
    payrollPaymentCount > 0 ||
    withdrawalCount > 0 ||
    walletTxCount > 0 ||
    associateWalletTxCount > 0;

  if (hasProtectedHistory) {
    throw new HttpError(
      409,
      'This Associate has employment, interview, attendance, agreement, or financial audit history that must be retained. Block or deactivate the account instead of deleting it.'
    );
  }

  await prisma.$transaction([
    prisma.guardDocument.deleteMany({ where: { guardUserId: guard.id } }),
    prisma.guardAvailability.deleteMany({ where: { guardUserId: guard.id } }),
    prisma.guardAadhaarVerification.deleteMany({ where: { guardUserId: guard.id } }),
    prisma.associateWallet.deleteMany({ where: { guardUserId: guard.id } }),
    ...(ticketIds.length ? [prisma.supportTicketMessage.deleteMany({ where: { ticketId: { in: ticketIds } } })] : []),
    prisma.supportTicket.deleteMany({ where: { userId: guard.id } }),
    prisma.notification.deleteMany({ where: { userId: guard.id } }),
    prisma.emailOtp.deleteMany({ where: { userId: guard.id } }),
    prisma.personalAccessToken.deleteMany({ where: { tokenableId: guard.id } }),
    prisma.guardProfile.deleteMany({ where: { userId: guard.id } }),
    prisma.user.delete({ where: { id: guard.id } }),
  ]);

  return res.json({ message: 'Associate deleted successfully.' });
}
