import crypto from 'crypto';
import fs from 'fs';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { absolutePathFor, removePrivateFile, storeFile } from '../utils/fileStorage';
import { HttpError } from '../utils/http';
import { APPROVED_EMPLOYMENT_TEXT_VERSION, EmploymentAgreementSnapshot, generateEmploymentAgreementPdf } from './employmentAgreementPdfService';
import { resolveJobSalaryRevision } from './salaryStructureService';

function agreementNumber(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = crypto.randomBytes(8);
  let value = '';
  for (let index = 0; index < 8; index += 1) value += alphabet[bytes[index] % alphabet.length];
  return `AGR-${new Date().getUTCFullYear()}-${value}`;
}

const hash = (buffer: Buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

function required(value: unknown, label: string) {
  const text = String(value ?? '').trim();
  if (!text) throw new HttpError(422, `${label} is required before generating the employment agreement.`);
  return text;
}

const joinedAddress = (parts: unknown[]) => parts.map(value => String(value ?? '').trim()).filter(Boolean).join(', ');

function parseSnapshot(value: string) {
  try { return JSON.parse(value) as Record<string, any>; }
  catch { throw new HttpError(409, 'The assigned salary revision snapshot is invalid.'); }
}

async function agreementContext(applicationId: string, db: Prisma.TransactionClient | typeof prisma = prisma) {
  const application = await db.jobApplication.findUnique({
    where: { id: applicationId },
    include: {
      job: { include: { company: true, site: true, salaryStructure: { include: { components: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] } } } } },
      salaryRevision: true,
    },
  });
  if (!application || application.status !== 'hired') throw new HttpError(404, 'Hired employment record not found.');
  const [associate, employer, offer] = await Promise.all([
    db.user.findUnique({ where: { id: application.guardUserId }, include: { guardProfile: true } }),
    application.employerUserId ? db.user.findUnique({ where: { id: application.employerUserId }, include: { employerProfile: true } }) : null,
    db.jobOffer.findFirst({ where: { applicationId: application.id, status: { in: ['accepted', 'joined', 'hired', 'confirmed'] } }, orderBy: { updatedAt: 'desc' } }),
  ]);
  if (!associate?.guardProfile) throw new HttpError(422, 'Associate profile is required before generating the employment agreement.');
  if (!employer) throw new HttpError(422, 'Employer account is required before generating the employment agreement.');
  if (!application.job.company) throw new HttpError(422, 'Approved company information is required before generating the employment agreement.');
  if (!application.job.site) throw new HttpError(422, 'Allocated site information is required before generating the employment agreement.');
  return { application, associate, employer, offer };
}

async function assignSalarySnapshot(applicationId: string, actorUserId: string) {
  return prisma.$transaction(async tx => {
    const context = await agreementContext(applicationId, tx);
    const commencement = context.offer?.startDate ?? context.application.job.startDate ?? new Date();

    // An employment record owns the salary terms captured when it was hired. Later
    // job-level revisions must never rewrite that historical employment snapshot.
    if (context.application.salarySnapshot && context.application.salaryAssignedAt) {
      return {
        ...context,
        salary: parseSnapshot(context.application.salarySnapshot),
        revision: context.application.salaryRevision,
        commencement: context.application.employmentStartedAt ?? commencement,
      };
    }

    let revision = context.application.salaryRevision;
    if (!revision) revision = await resolveJobSalaryRevision(tx, context.application.jobId, commencement);

    let salary: Record<string, any>;
    if (revision) {
      salary = { ...parseSnapshot(revision.structureSnapshot), salary_revision_id: revision.id, salary_revision_version: revision.version, effective_from: revision.effectiveFrom.toISOString(), effective_until: revision.effectiveUntil?.toISOString() ?? null };
    } else if (context.application.job.salaryStructure) {
      const structure = context.application.job.salaryStructure;
      salary = {
        payment_frequency: context.application.job.paymentType ?? 'Monthly',
        gross_monthly: structure.grossMonthly.toString(), deductions_monthly: structure.deductionsMonthly.toString(), net_monthly: structure.netMonthly.toString(),
        employer_contributions_monthly: structure.employerContributionsMonthly.toString(), employer_cost_monthly: structure.employerCostMonthly.toString(), annual_ctc: structure.annualCtc.toString(),
        calculation_version: structure.calculationVersion, salary_revision_version: 1, effective_from: commencement.toISOString(),
        components: structure.components.map(component => ({
          code: component.code, name: component.name, category: component.category, calculation_type: component.calculationType,
          fixed_amount: component.fixedAmount?.toString() ?? null, percentage: component.percentage?.toString() ?? null,
          percentage_basis: component.percentageBasis, monthly_amount: component.monthlyAmount.toString(), enabled: component.enabled,
          classification: component.classification, statutory_code: component.statutoryCode, sort_order: component.sortOrder,
        })),
      };
    } else {
      const legacy = context.offer?.offeredSalary ?? context.application.job.salaryAmount;
      if (legacy == null) throw new HttpError(422, 'A salary structure or explicit offered salary is required before generating the agreement.');
      salary = {
        payment_frequency: context.application.job.paymentType ?? 'Legacy', gross_monthly: legacy.toString(), deductions_monthly: '0.00', net_monthly: legacy.toString(),
        employer_contributions_monthly: '0.00', employer_cost_monthly: legacy.toString(), annual_ctc: '0.00', calculation_version: 'legacy', salary_revision_version: 1,
        effective_from: commencement.toISOString(), components: [{ code: 'LEGACY_GROSS', name: 'Legacy gross salary (component breakup unavailable)', category: 'earning', calculation_type: 'fixed', fixed_amount: legacy.toString(), monthly_amount: legacy.toString(), enabled: true, sort_order: 1 }],
      };
    }

    await tx.jobApplication.update({
      where: { id: context.application.id },
      data: {
        salaryRevisionId: revision?.id ?? null, salarySnapshot: JSON.stringify(salary),
        salaryAssignedAt: context.application.salaryAssignedAt ?? new Date(), employmentStartedAt: context.application.employmentStartedAt ?? commencement,
      },
    });
    await tx.applicationStatusLog.create({ data: { applicationId: context.application.id, changedBy: actorUserId === 'system' ? null : actorUserId, oldStatus: context.application.status, newStatus: context.application.status, remarks: `Salary revision ${revision?.version ?? 'legacy'} assigned to employment record.` } });
    return { ...context, salary, revision, commencement };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

function buildSnapshot(context: Awaited<ReturnType<typeof assignSalarySnapshot>>, number: string, version: number): EmploymentAgreementSnapshot {
  const { application, associate, employer, offer, salary, commencement } = context;
  const company = application.job.company!;
  const site = application.job.site!;
  const generated = new Date();
  return {
    agreement_number: number, version, generated_at: generated.toISOString(),
    company: {
      name: required(company.companyName, 'Company name'),
      address: required(joinedAddress([company.registeredAddress, company.city, company.state, company.pincode]), 'Company address'),
      email: company.companyEmail, phone: company.companyPhone,
    },
    employer: { name: required(employer.fullName, 'Employer name'), designation: employer.employerProfile?.designation, email: employer.email, mobile: employer.mobile },
    associate: {
      name: required(associate.guardProfile?.fullName ?? associate.fullName, 'Associate name'),
      employee_id: required(associate.guardProfile?.employeeId, 'Universal Associate Employee ID'),
      address: joinedAddress([associate.guardProfile?.address, associate.guardProfile?.city, associate.guardProfile?.state, associate.guardProfile?.pincode]) || null,
      email: associate.email, mobile: associate.mobile ?? associate.guardProfile?.mobile,
    },
    job: {
      title: required(application.job.title, 'Job title'), designation: required(application.job.guardType ?? application.job.category ?? application.job.title, 'Designation'),
      employment_type: application.job.durationType ?? application.job.paymentType ?? 'Employment',
      hiring_date: (application.reviewedAt ?? application.updatedAt).toISOString(), commencement_date: commencement.toISOString(),
      duty_hours: offer?.dutyHours ?? application.job.dutyHours, shift_type: offer?.shiftType ?? application.job.shiftType,
    },
    site: { name: required(site.siteName, 'Allocated site'), address: required(joinedAddress([site.address, site.city, site.state, site.pincode]), 'Allocated site address') },
    salary, legal_text_version: APPROVED_EMPLOYMENT_TEXT_VERSION,
  };
}

export async function ensureEmploymentAgreementForApplication(applicationId: string, actorUserId?: string) {
  const application = await prisma.jobApplication.findUnique({ where: { id: applicationId }, select: { jobId: true, guardUserId: true, employerUserId: true } });
  if (!application) throw new HttpError(404, 'Employment record not found.');
  const current = await prisma.agreement.findFirst({ where: { jobId: application.jobId, guardUserId: application.guardUserId, employerUserId: application.employerUserId }, orderBy: { version: 'desc' } });
  if (current?.documentPath && current.documentHash) return current;

  const context = await assignSalarySnapshot(applicationId, actorUserId ?? 'system');
  const number = current?.agreementNumber ?? agreementNumber();
  const version = current?.version ?? 1;
  const snapshot = buildSnapshot(context, number, version);
  const pdf = await generateEmploymentAgreementPdf(snapshot);
  const stored = storeFile('agreements', context.application.guardUserId, { originalname: `${number}-v${version}.pdf`, mimetype: 'application/pdf', size: pdf.length, buffer: pdf });
  let storedFileUsed = false;
  try {
    const agreement = await prisma.$transaction(async tx => {
      const latest = await tx.agreement.findFirst({
        where: { jobId: context.application.jobId, guardUserId: context.application.guardUserId, employerUserId: context.application.employerUserId },
        orderBy: { version: 'desc' },
      });
      if (latest?.documentPath && latest.documentHash) return latest;
      const target = latest ?? current;
      const data = {
        offerId: context.offer?.id ?? target?.offerId ?? null, jobId: context.application.jobId, guardUserId: context.application.guardUserId,
        employerUserId: context.application.employerUserId, siteId: context.application.siteId ?? context.application.job.siteId,
        agreementNumber: target?.agreementNumber ?? number, title: `Employment Agreement - ${context.application.job.title}`,
        terms: JSON.stringify({ legal_text_version: APPROVED_EMPLOYMENT_TEXT_VERSION, annexure_a: snapshot.salary }),
        effectiveFrom: context.commencement, effectiveUntil: context.application.job.endDate, status: target?.status ?? 'pending',
        employerConfirmationStatus: target?.employerConfirmationStatus ?? 'pending', guardConfirmationStatus: target?.guardConfirmationStatus ?? 'pending',
        platformConfirmationStatus: target?.platformConfirmationStatus ?? 'pending', version: target?.version ?? version, salaryRevisionId: context.revision?.id ?? null,
        employmentSnapshot: JSON.stringify(snapshot), documentPath: stored.path, documentHash: hash(pdf), generatedAt: new Date(snapshot.generated_at),
        generatedByUserId: actorUserId ?? context.application.guardUserId,
      };
      const saved = target ? await tx.agreement.update({ where: { id: target.id }, data }) : await tx.agreement.create({ data });
      await tx.agreementAuditEvent.create({ data: { agreementId: saved.id, actorUserId: actorUserId ?? null, action: 'generated', metadata: JSON.stringify({ version: data.version, document_hash: data.documentHash, salary_revision_id: data.salaryRevisionId, legal_text_version: APPROVED_EMPLOYMENT_TEXT_VERSION }) } });
      storedFileUsed = true;
      return saved;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (!storedFileUsed) removePrivateFile(stored.path);
    return agreement;
  } catch (error) { removePrivateFile(stored.path); throw error; }
}

export async function regenerateEmploymentAgreement(applicationId: string, actorUserId: string, reason: string) {
  const context = await assignSalarySnapshot(applicationId, actorUserId);
  const previous = await prisma.agreement.findFirst({ where: { jobId: context.application.jobId, guardUserId: context.application.guardUserId, employerUserId: context.application.employerUserId }, orderBy: { version: 'desc' } });
  if (previous && ['signed', 'confirmed'].includes(previous.status)) throw new HttpError(409, 'A confirmed or signed agreement cannot be replaced. Use a separately approved amendment workflow.');
  const number = agreementNumber();
  const version = (previous?.version ?? 0) + 1;
  const snapshot = buildSnapshot(context, number, version);
  const pdf = await generateEmploymentAgreementPdf(snapshot);
  const stored = storeFile('agreements', context.application.guardUserId, { originalname: `${number}-v${version}.pdf`, mimetype: 'application/pdf', size: pdf.length, buffer: pdf });
  try {
    return await prisma.$transaction(async tx => {
      const latest = await tx.agreement.findFirst({
        where: { jobId: context.application.jobId, guardUserId: context.application.guardUserId, employerUserId: context.application.employerUserId },
        orderBy: { version: 'desc' },
      });
      if (latest?.id !== previous?.id || (latest?.version ?? 0) !== (previous?.version ?? 0)) {
        throw new HttpError(409, 'The agreement changed while this version was being generated. Refresh and retry.');
      }
      if (previous) await tx.agreement.update({ where: { id: previous.id }, data: { status: 'superseded' } });
      const agreement = await tx.agreement.create({ data: {
        offerId: context.offer?.id ?? null, jobId: context.application.jobId, guardUserId: context.application.guardUserId,
        employerUserId: context.application.employerUserId, siteId: context.application.siteId ?? context.application.job.siteId,
        agreementNumber: number, title: `Employment Agreement - ${context.application.job.title}`,
        terms: JSON.stringify({ legal_text_version: APPROVED_EMPLOYMENT_TEXT_VERSION, annexure_a: snapshot.salary }),
        effectiveFrom: context.commencement, effectiveUntil: context.application.job.endDate, status: 'pending', version,
        salaryRevisionId: context.revision?.id ?? null, employmentSnapshot: JSON.stringify(snapshot), documentPath: stored.path,
        documentHash: hash(pdf), generatedAt: new Date(snapshot.generated_at), generatedByUserId: actorUserId, supersedesAgreementId: previous?.id ?? null,
      } });
      await tx.agreementAuditEvent.create({ data: { agreementId: agreement.id, actorUserId, action: 'regenerated', metadata: JSON.stringify({ reason, previous_agreement_id: previous?.id ?? null, version }) } });
      return agreement;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) { removePrivateFile(stored.path); throw error; }
}

export async function assertEmployerHiredAgreementAccess(userId: string, role: string, applicationId: string) {
  const application = await prisma.jobApplication.findUnique({ where: { id: applicationId } });
  if (!application || application.status !== 'hired') throw new HttpError(404, 'Employment agreement not found.');
  if (role !== 'super_admin' && application.employerUserId !== userId) throw new HttpError(403, 'Forbidden.');
  return ensureEmploymentAgreementForApplication(application.id, userId);
}

export async function assertAgreementDocument(agreement: { documentPath: string | null; documentHash: string | null }) {
  if (!agreement.documentPath || !agreement.documentHash) throw new HttpError(409, 'Agreement PDF is unavailable.');
  const absolute = absolutePathFor(agreement.documentPath);
  if (!fs.existsSync(absolute)) throw new HttpError(404, 'Agreement PDF file is missing.');
  const file = fs.readFileSync(absolute);
  if (hash(file) !== agreement.documentHash) throw new HttpError(409, 'Agreement PDF integrity verification failed.');
  return absolute;
}
