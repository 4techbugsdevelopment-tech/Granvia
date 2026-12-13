import { Request, Response } from 'express';
import { prisma } from '../prisma';
import { HttpError } from '../utils/http';
import { snakeKeys } from '../utils/serialize';

// Port of App\Http\Controllers\NotificationController.

/** GET /me/notifications */
export async function index(req: Request, res: Response) {
  const rows = await prisma.notification.findMany({
    where: { userId: req.user!.id },
    orderBy: { createdAt: 'desc' },
  });
  return res.json(snakeKeys(rows));
}

/** PATCH /me/notifications/:notification/read */
export async function markRead(req: Request, res: Response) {
  const notification = await prisma.notification.findUnique({ where: { id: req.params.notification } });
  if (!notification) throw new HttpError(404, 'Not found.');
  if (notification.userId !== req.user!.id) throw new HttpError(403, 'Forbidden.');

  const updated = await prisma.notification.update({ where: { id: notification.id }, data: { isRead: true } });
  return res.json(snakeKeys(updated));
}

type NotificationDestination = { page: string; record_id?: string | null };

export function notificationDestinationPage(role: string, type: string): string | null {
  const value = type.toLowerCase();
  const admin = role === 'super_admin' || role === 'admin_employee';
  if (admin) {
    if (value.includes('attendance')) return 'attendance';
    if (value.includes('interview') || value.includes('application') || value.includes('hiring') || value.includes('offer')) return 'hiring';
    if (value.includes('job')) return 'jobs';
    if (value.includes('associate') || value.includes('guard') || value.includes('verification')) return 'guards';
    if (value.includes('company') || value.includes('employer')) return 'employers';
    if (value.includes('wallet') || value.includes('payment') || value.includes('withdrawal') || value.includes('payroll')) return 'wallet';
    return null;
  }
  if (role === 'employer') {
    if (value.includes('attendance')) return 'attendance';
    if (value.includes('interview')) return 'interviews';
    if (value.includes('application') || value.includes('hiring') || value.includes('offer') || value.includes('associate')) return 'applicants';
    if (value.includes('job')) return 'jobs';
    if (value.includes('site') || value.includes('transfer')) return 'sites';
    if (value.includes('company')) return 'companies';
    if (value.includes('wallet') || value.includes('payment') || value.includes('recharge')) return 'wallet';
    if (value.includes('agreement')) return 'agreements';
    return null;
  }
  if (value.includes('attendance')) return 'attendance';
  if (value.includes('verification') || value.includes('aadhaar') || value.includes('document')) return 'profile';
  if (value.includes('agreement')) return 'agreement';
  if (value.includes('wallet') || value.includes('withdrawal')) return 'wallet';
  if (value.includes('payroll') || value.includes('payslip')) return 'payslips';
  if (value.includes('application') || value.includes('interview') || value.includes('offer') || value.includes('hiring')) return 'applications';
  if (value.includes('job')) return 'jobs';
  return null;
}

async function validateTypedRecord(role: string, userId: string, type: string, recordId: string): Promise<boolean> {
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(recordId)) return true;
  if (type.includes('hiring_') || type.includes('application') || type.includes('offer') || type.includes('interview')) {
    const application = await prisma.jobApplication.findFirst({
      where: {
        id: recordId,
        ...(role === 'employer' ? { employerUserId: userId } : role === 'guard' ? { guardUserId: userId } : {}),
      },
      select: { id: true },
    });
    return Boolean(application);
  }
  return true;
}

/** GET /me/notifications/:notification/destination */
export async function destination(req: Request, res: Response) {
  const notification = await prisma.notification.findUnique({ where: { id: req.params.notification } });
  if (!notification) throw new HttpError(404, 'Notification not found.');
  if (notification.userId !== req.user!.id) throw new HttpError(403, 'Forbidden.');

  const [baseType, recordId] = notification.type.split(':', 2);
  const role = req.user!.role;
  const page = notificationDestinationPage(role, baseType);
  if (!page) return res.json({ available: false, reason: 'This notification has no linked destination.' });
  if (recordId && !(await validateTypedRecord(role, req.user!.id, baseType, recordId))) {
    return res.json({ available: false, reason: 'The linked record is unavailable, archived, or outside your access.' });
  }
  const result: NotificationDestination = { page, record_id: recordId ?? null };
  return res.json({ available: true, destination: result });
}
