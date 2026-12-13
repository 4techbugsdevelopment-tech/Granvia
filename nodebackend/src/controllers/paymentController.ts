import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../prisma';
import { snakeKeys, toPrismaData } from '../utils/serialize';
import { attachGuardProfiles } from '../utils/enrich';
import { HttpError } from '../utils/http';
import { issueOtp, verifyOtp } from '../services/otpService';
import { debitEmployerWalletForPayment } from './walletController';

function auditFromRequest(req: Request, kind: string, details?: Record<string, unknown>) {
  return {
    kind,
    sourceUrl: req.get('referer')?.trim() || req.get('origin')?.trim() || undefined,
    requestUrl: `${req.protocol}://${req.get('host')}${req.originalUrl}`,
    origin: req.get('origin')?.trim() || undefined,
    referer: req.get('referer')?.trim() || undefined,
    environment: process.env.NODE_ENV ?? 'unknown',
    details,
  };
}

// Port of App\Http\Controllers\PaymentController.

const createSchema = z.object({
  guard_user_id: z.string().uuid().nullish(),
  job_id: z.string().uuid().nullish(),
  application_id: z.string().uuid().nullish(),
  amount: z.coerce.number().positive(),
  payment_method: z.string().nullish(),
});

/** GET /employer/payments */
export async function index(req: Request, res: Response) {
  const companyId = req.query.company_id as string | undefined;
  const rows = await prisma.payment.findMany({
    where: {
      employerUserId: req.user!.id,
      ...(companyId ? { job: { companyId } } : {}),
    },
    include: { job: { select: { id: true, title: true } } },
    orderBy: { createdAt: 'desc' },
  });
  const shaped = snakeKeys(rows) as Array<Record<string, unknown> & { guard_user_id?: string }>;
  return res.json(await attachGuardProfiles(shaped));
}

/** POST /employer/payments */
export async function store(req: Request, res: Response) {
  const data = createSchema.parse(req.body);
  if (data.application_id) {
    const application = await prisma.jobApplication.findFirst({
      where: { id: data.application_id, employerUserId: req.user!.id },
      include: { job: { select: { paymentType: true } } },
    });
    if (!application) throw new HttpError(404, 'Application not found.');
    const frequency = String(application.job.paymentType ?? '').trim().toLowerCase();
    if (frequency === 'daily') throw new HttpError(422, 'Daily job payouts are created from approved attendance. A separate manual job payment would duplicate the configured daily settlement.');
    if (frequency === 'weekly' || frequency === 'monthly' || frequency === 'custom') throw new HttpError(422, `${application.job.paymentType} job payouts must use a completed full-period payroll and the finalized Employer-wallet payout.`);
    const existing = await prisma.payment.findFirst({
      where: {
        employerUserId: req.user!.id,
        applicationId: data.application_id,
        paymentStatus: { in: ['pending', 'otp_sent', 'completed'] },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (existing?.paymentStatus === 'completed') {
      throw new HttpError(409, 'This application has already been paid.');
    }
    if (existing) {
      return res.json(snakeKeys(existing));
    }
  }

  const created = await prisma.payment.create({
    data: {
      ...toPrismaData(data),
      employerUserId: req.user!.id,
      paymentStatus: 'pending',
    } as never,
  });
  return res.status(201).json(snakeKeys(created));
}

// --- cash payment OTP confirmation ----------------------------------------

async function loadOwnedPayment(paymentId: string, employerId: string) {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment) throw new HttpError(404, 'Not found.');
  if (payment.employerUserId !== employerId) throw new HttpError(403, 'Forbidden.');
  return payment;
}

/** POST /employer/payments/:payment/request-otp — email a cash-payment code to the guard. */
export async function requestCashOtp(req: Request, res: Response) {
  const payment = await loadOwnedPayment(req.params.payment, req.user!.id);
  if (payment.paymentStatus === 'completed') {
    throw new HttpError(422, 'This payment is already completed.');
  }
  if (!payment.guardUserId) {
    throw new HttpError(422, 'This payment has no associated guard.');
  }

  const guard = await prisma.user.findUnique({ where: { id: payment.guardUserId } });
  if (!guard) throw new HttpError(422, 'Guard account not found.');

  const otp = await issueOtp({
    email: guard.email,
    purpose: 'cash_payment',
    userId: guard.id,
    referenceId: payment.id,
    audit: auditFromRequest(req, 'cash_payment_otp', {
      payment_id: payment.id,
      guard_user_id: guard.id,
    }),
  });

  await prisma.payment.update({
    where: { id: payment.id },
    data: { paymentMethod: payment.paymentMethod ?? 'cash', paymentStatus: 'otp_sent' },
  });

  return res.json({ sent_to: guard.email, payment_id: payment.id, ...(otp.dev_otp ? { dev_otp: otp.dev_otp } : {}) });
}

/** POST /employer/payments/:payment/confirm-otp — verify the guard's code and mark paid. */
export async function confirmCashOtp(req: Request, res: Response) {
  const { otp } = z.object({ otp: z.string().min(4) }).parse(req.body);
  const payment = await loadOwnedPayment(req.params.payment, req.user!.id);
  if (payment.paymentStatus === 'completed') {
    throw new HttpError(422, 'This payment is already completed.');
  }

  const guard = payment.guardUserId ? await prisma.user.findUnique({ where: { id: payment.guardUserId } }) : null;
  if (!guard) throw new HttpError(422, 'Guard account not found.');

  await verifyOtp({ email: guard.email, purpose: 'cash_payment', otp, referenceId: payment.id });

  const updated = await prisma.$transaction(async (tx) => {
    const current = await tx.payment.findUnique({
      where: { id: payment.id },
      include: { job: { select: { title: true } } },
    });
    if (!current) throw new HttpError(404, 'Not found.');
    if (current.paymentStatus === 'completed') throw new HttpError(422, 'This payment is already completed.');

    await debitEmployerWalletForPayment(tx, {
      employerUserId: req.user!.id,
      amount: Number(current.amount),
      paymentId: current.id,
      jobId: current.jobId,
      guardUserId: current.guardUserId,
      purpose: current.job ? `Payment debited for ${current.job.title}` : 'Associate payment debit',
      metadata: {
        application_id: current.applicationId,
        payment_method: current.paymentMethod ?? 'wallet_otp',
      },
    });

    const associateWallet = await tx.associateWallet.upsert({
      where: { guardUserId: guard.id },
      create: { guardUserId: guard.id },
      update: {},
    });
    const alreadyCredited = await tx.associateWalletTransaction.findFirst({
      where: { referenceType: 'payment', referenceId: current.id },
    });
    if (!alreadyCredited) {
      await tx.associateWalletTransaction.create({
        data: {
          walletId: associateWallet.id,
          transactionType: 'credit',
          amount: current.amount,
          purpose: current.job ? `Completed shift payment - ${current.job.title}` : 'Completed shift payment',
          referenceType: 'payment',
          referenceId: current.id,
        },
      });
      await tx.associateWallet.update({
        where: { id: associateWallet.id },
        data: { availableBalance: { increment: Number(current.amount) } },
      });
    }

    return tx.payment.update({
      where: { id: current.id },
      data: { paymentStatus: 'completed', paymentDate: new Date(), paymentMethod: current.paymentMethod ?? 'wallet_otp' },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

  return res.json(snakeKeys(updated));
}
