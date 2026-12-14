import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma';
import { assertAgreementDocument, ensureEmploymentAgreementForApplication, regenerateEmploymentAgreement } from '../services/employmentAgreementService';
import { HttpError } from '../utils/http';
import { snakeKeys } from '../utils/serialize';

const generateSchema = z.object({ application_id: z.string().uuid() });
const regenerateSchema = z.object({ application_id: z.string().uuid(), reason: z.string().trim().min(5).max(1000) });
const employerConfirmSchema = z.object({ employer_confirmation_status: z.literal('confirmed') }).strict();
const associateConfirmSchema = z.object({ confirmation: z.literal(true) }).strict();

function publicAgreement(row: any) {
  let snapshot = null;
  try { snapshot = row.employmentSnapshot ? JSON.parse(row.employmentSnapshot) : null; } catch { snapshot = null; }
  return snakeKeys({ ...row, employmentSnapshot: snapshot, documentPath: undefined, documentHash: row.documentHash ?? null });
}

async function employerAgreement(id: string, userId: string) {
  const row = await prisma.agreement.findUnique({ where: { id }, include: { job: { select: { id: true, title: true, companyId: true } }, auditEvents: { orderBy: { createdAt: 'asc' } } } });
  if (!row) throw new HttpError(404, 'Agreement not found.');
  if (row.employerUserId !== userId) throw new HttpError(403, 'Forbidden.');
  return row;
}

/** GET /employer/agreements */
export async function index(req: Request, res: Response) {
  const companyId = typeof req.query.company_id === 'string' ? req.query.company_id : undefined;
  const rows = await prisma.agreement.findMany({
    where: { employerUserId: req.user!.id, ...(companyId ? { job: { companyId } } : {}) },
    include: { job: { select: { id: true, title: true, companyId: true } }, auditEvents: { orderBy: { createdAt: 'asc' } } },
    orderBy: [{ createdAt: 'desc' }, { version: 'desc' }],
  });
  const guardIds = [...new Set(rows.map(row => row.guardUserId).filter((id): id is string => Boolean(id)))];
  const profiles = guardIds.length ? await prisma.guardProfile.findMany({ where: { userId: { in: guardIds } }, select: { userId: true, fullName: true, employeeId: true } }) : [];
  const byGuard = new Map(profiles.map(profile => [profile.userId, profile]));
  return res.json(rows.map(row => ({ ...publicAgreement(row), guard_profile: snakeKeys(byGuard.get(row.guardUserId ?? '') ?? null) })));
}

/** POST /employer/agreements — idempotently generate from an accepted/hired application. */
export async function store(req: Request, res: Response) {
  const input = generateSchema.parse(req.body);
  const application = await prisma.jobApplication.findUnique({ where: { id: input.application_id } });
  if (!application) throw new HttpError(404, 'Employment record not found.');
  if (application.employerUserId !== req.user!.id) throw new HttpError(403, 'Forbidden.');
  const agreement = await ensureEmploymentAgreementForApplication(application.id, req.user!.id);
  return res.status(201).json(publicAgreement(agreement));
}

/** POST /employer/agreements/regenerate */
export async function regenerate(req: Request, res: Response) {
  const input = regenerateSchema.parse(req.body);
  const application = await prisma.jobApplication.findUnique({ where: { id: input.application_id } });
  if (!application) throw new HttpError(404, 'Employment record not found.');
  if (application.employerUserId !== req.user!.id) throw new HttpError(403, 'Forbidden.');
  const agreement = await regenerateEmploymentAgreement(application.id, req.user!.id, input.reason);
  return res.status(201).json(publicAgreement(agreement));
}

/** PATCH /employer/agreements/:agreement — employer acceptance only. */
export async function update(req: Request, res: Response) {
  const row = await employerAgreement(req.params.agreement, req.user!.id);
  employerConfirmSchema.parse(req.body);
  if (['superseded', 'cancelled', 'void'].includes(row.status)) throw new HttpError(409, 'This agreement version cannot be confirmed.');
  const now = new Date();
  const confirmed = row.guardConfirmationStatus === 'confirmed';
  const updated = await prisma.$transaction(async tx => {
    const agreement = await tx.agreement.update({ where: { id: row.id }, data: { employerConfirmationStatus: 'confirmed', status: confirmed ? 'confirmed' : 'pending', signedAt: confirmed ? now : row.signedAt } });
    await tx.agreementAuditEvent.create({ data: { agreementId: row.id, actorUserId: req.user!.id, action: 'employer_confirmed', metadata: JSON.stringify({ version: row.version }) } });
    return agreement;
  });
  return res.json(publicAgreement(updated));
}

export async function employerDownload(req: Request, res: Response) {
  const row = await employerAgreement(req.params.agreement, req.user!.id);
  const absolute = await assertAgreementDocument(row);
  await prisma.agreementAuditEvent.create({ data: { agreementId: row.id, actorUserId: req.user!.id, action: 'downloaded', metadata: JSON.stringify({ role: 'employer' }) } });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.query.disposition === 'inline') return res.sendFile(absolute);
  return res.download(absolute, `${row.agreementNumber}-v${row.version}.pdf`);
}

/** GET /guard/employment-agreements */
export async function guardIndex(req: Request, res: Response) {
  const rows = await prisma.agreement.findMany({
    where: { guardUserId: req.user!.id, documentPath: { not: null } },
    include: { job: { select: { id: true, title: true, company: { select: { companyName: true } }, site: { select: { siteName: true } } } }, auditEvents: { orderBy: { createdAt: 'asc' } } },
    orderBy: [{ createdAt: 'desc' }, { version: 'desc' }],
  });
  return res.json(rows.map(publicAgreement));
}

export async function guardConfirm(req: Request, res: Response) {
  associateConfirmSchema.parse(req.body);
  const row = await prisma.agreement.findUnique({ where: { id: req.params.agreement } });
  if (!row) throw new HttpError(404, 'Agreement not found.');
  if (row.guardUserId !== req.user!.id) throw new HttpError(403, 'Forbidden.');
  if (['superseded', 'cancelled', 'void'].includes(row.status)) throw new HttpError(409, 'This agreement version cannot be confirmed.');
  const now = new Date();
  const confirmed = row.employerConfirmationStatus === 'confirmed';
  const updated = await prisma.$transaction(async tx => {
    const agreement = await tx.agreement.update({ where: { id: row.id }, data: { guardConfirmationStatus: 'confirmed', status: confirmed ? 'confirmed' : 'pending', signedAt: confirmed ? now : row.signedAt } });
    await tx.agreementAuditEvent.create({ data: { agreementId: row.id, actorUserId: req.user!.id, action: 'associate_confirmed', metadata: JSON.stringify({ version: row.version }) } });
    return agreement;
  });
  return res.json(publicAgreement(updated));
}

export async function guardDownload(req: Request, res: Response) {
  const row = await prisma.agreement.findUnique({ where: { id: req.params.agreement } });
  if (!row) throw new HttpError(404, 'Agreement not found.');
  if (row.guardUserId !== req.user!.id) throw new HttpError(403, 'Forbidden.');
  const absolute = await assertAgreementDocument(row);
  await prisma.agreementAuditEvent.create({ data: { agreementId: row.id, actorUserId: req.user!.id, action: 'downloaded', metadata: JSON.stringify({ role: 'associate' }) } });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.query.disposition === 'inline') return res.sendFile(absolute);
  return res.download(absolute, `${row.agreementNumber}-v${row.version}.pdf`);
}
