import type { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma';
import { HttpError } from '../utils/http';
import { parseJsonField, snakeKeys } from '../utils/serialize';
import { reportDateRange, validateDateOrder } from '../reporting/query';
import { requestBaseUrl } from '../utils/requestBaseUrl';
import { urlFor } from '../utils/fileStorage';

const filtersSchema = z.object({
  date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
}).strict();

async function scope(req: Request, guardUserId: string) {
  const admin = req.user!.role === 'super_admin' || req.user!.role === 'admin_employee';
  if (admin) return { admin: true, employerUserId: undefined as string | undefined };
  if (req.user!.role !== 'employer') throw new HttpError(403, 'Forbidden.');
  const related = await prisma.jobApplication.findFirst({ where: { guardUserId, employerUserId: req.user!.id }, select: { id: true } });
  if (!related) throw new HttpError(403, 'This Associate is not connected to your organization.');
  return { admin: false, employerUserId: req.user!.id };
}

export async function show(req: Request, res: Response) {
  const filters = filtersSchema.parse(req.query);
  validateDateOrder(filters);
  const guard = await prisma.user.findFirst({
    where: { id: req.params.guard, role: 'guard' },
    include: { guardProfile: true },
  });
  if (!guard) throw new HttpError(404, 'Associate account not found.');
  const access = await scope(req, guard.id);
  const owner = access.employerUserId;
  const attendanceDate = reportDateRange(filters, 'calendar');
  const [applications, attendance, documents, interviews, payroll] = await Promise.all([
    prisma.jobApplication.findMany({
      where: { guardUserId: guard.id, ...(owner ? { employerUserId: owner } : {}) },
      include: { job: { select: { id: true, title: true, status: true, startDate: true, endDate: true, company: { select: { id: true, companyName: true } }, site: { select: { id: true, siteName: true } } } } },
      orderBy: [{ appliedAt: 'desc' }, { id: 'desc' }],
      take: 200,
    }),
    prisma.attendanceRecord.findMany({
      where: { guardUserId: guard.id, ...(owner ? { employerUserId: owner } : {}), ...(Object.keys(attendanceDate).length ? { attendanceDate } : {}) },
      include: { job: { select: { id: true, title: true, company: { select: { id: true, companyName: true } }, site: { select: { id: true, siteName: true } } } } },
      orderBy: [{ attendanceDate: 'desc' }, { inTime: 'desc' }],
      take: 500,
    }),
    prisma.guardDocument.findMany({ where: { guardUserId: guard.id }, orderBy: { createdAt: 'desc' } }),
    prisma.interviewRequest.findMany({ where: { guardUserId: guard.id, ...(owner ? { employerUserId: owner } : {}) }, include: { job: { select: { id: true, title: true, company: { select: { id: true, companyName: true } }, site: { select: { id: true, siteName: true } } } }, auditEvents: { orderBy: { createdAt: 'desc' }, take: 25 } }, orderBy: { createdAt: 'desc' }, take: 200 }),
    prisma.payrollResult.findMany({ where: { guardUserId: guard.id, ...(owner ? { run: { employerUserId: owner } } : {}) }, include: { job: { select: { id: true, title: true, paymentType: true } }, run: { include: { period: true } }, payment: true }, orderBy: { createdAt: 'desc' }, take: 200 }),
  ]);
  const approved = attendance.filter(row => ['approved', 'verified', 'present'].includes(row.status.toLowerCase()));
  const explicitAbsence = attendance.filter(row => row.status.toLowerCase() === 'absent');
  const totalHours = attendance.reduce((sum, row) => sum + Number(row.totalHours ?? 0), 0);
  const activeStatuses = new Set(['selected', 'offer_sent', 'accepted', 'joined', 'hired', 'leave_requested']);
  const current = applications.find(application => activeStatuses.has(application.status.toLowerCase()));
  const baseUrl = requestBaseUrl(req);

  return res.json({
    personal: {
      id: guard.id,
      full_name: guard.fullName,
      email: guard.email,
      mobile: guard.mobile,
      profile_type: guard.profileType,
      account_status: guard.accountStatus,
      email_verified_at: guard.emailVerifiedAt,
      avatar_url: guard.guardProfile?.avatarUrl ?? guard.avatarUrl,
      registered_at: guard.createdAt,
      profile: guard.guardProfile ? snakeKeys({
        ...guard.guardProfile,
        skills: parseJsonField(guard.guardProfile.skills) ?? [],
        languages: parseJsonField(guard.guardProfile.languages) ?? [],
      }) : null,
    },
    employment: {
      status: current ? current.status : 'not_currently_hired',
      current_job: current?.job ?? null,
      applications: snakeKeys(applications),
    },
    attendance: {
      summary: {
        total_records: attendance.length,
        total_attendance_days: new Set(attendance.map(row => row.attendanceDate.toISOString().slice(0, 10))).size,
        present_days: new Set(approved.map(row => row.attendanceDate.toISOString().slice(0, 10))).size,
        absent_days: explicitAbsence.length ? new Set(explicitAbsence.map(row => row.attendanceDate.toISOString().slice(0, 10))).size : null,
        total_working_hours: Number(totalHours.toFixed(2)),
        absent_days_note: explicitAbsence.length ? null : 'Scheduled absences are not stored as attendance records, so an absent-day total is unavailable.',
      },
      records: snakeKeys(attendance),
    },
    documents: documents.map(document => ({
      ...snakeKeys(document),
      file_size: document.fileSize?.toString() ?? null,
      download_url: urlFor('guard-documents', document.filePath, baseUrl),
    })),
    interviews: snakeKeys(interviews),
    salary: {
      summary: {
        payroll_results: payroll.length,
        finalized_results: payroll.filter(row => row.status === 'finalized').length,
        finalized_net_total: payroll.filter(row => row.status === 'finalized').reduce((sum, row) => sum + Number(row.netPayable), 0).toFixed(2),
        completed_wallet_payouts: payroll.filter(row => row.payment?.status === 'completed').length,
      },
      payroll_results: snakeKeys(payroll),
    },
    scope: { employer_restricted: !access.admin, employer_user_id: owner ?? null },
  });
}
