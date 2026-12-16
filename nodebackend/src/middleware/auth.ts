import { NextFunction, Request, Response } from 'express';
import { prisma } from '../prisma';
import { resolveTokenUserId } from '../utils/token';
import { adminEmployeeSession } from '../services/adminEmployeeSession';
import { applyAdminEmployerAccess } from '../services/adminEmployerAccess';
import { applyAdminAssociateAccess } from '../services/adminAssociateAccess';

// Augment Express Request with the authenticated user + raw token.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: Awaited<ReturnType<typeof prisma.user.findUnique>>;
      bearerToken?: string;
      managedCompanyActorId?: string;
      managedCompanyId?: string;
      adminEmployerAccess?: {
        actor_id: string; actor_name: string; employer_id: string;
        employer_name: string; employer_status: string;
      };
      adminAssociateAccess?: {
        actor_id: string; actor_name: string; associate_id: string;
        associate_name: string; associate_status: string;
      };
      delegatedAdminOwnerId?: string;
      delegatedAdminPermissions?: string[];
    }
  }
}

/** Bearer-token auth guard for protected routes. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.header('authorization') ?? '';
  const match = header.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    return res.status(401).json({ message: 'Unauthenticated.' });
  }

  const bearer = match[1].trim();
  const userId = await resolveTokenUserId(bearer);
  if (!userId) {
    return res.status(401).json({ message: 'Unauthenticated.' });
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    return res.status(401).json({ message: 'Unauthenticated.' });
  }

  req.user = user;
  if (user.isReviewAccount) {
    if (process.env.REVIEW_ACCOUNTS_ENABLED !== 'true' || process.env.REVIEW_DATA_MODE !== 'isolated' || user.reviewRevokedAt) {
      return res.status(403).json({ message: 'This review account is currently unavailable.' });
    }
    const path = req.originalUrl.split('?')[0];
    const mutation = !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase());
    const externalOrFinancial = /\/(payments?|wallet|withdrawals?|payroll|recharge|sms|email|aadhaar\/send-otp)(\/|$)/i.test(path);
    if ((user.role === 'super_admin' && mutation) || (mutation && externalOrFinancial)) {
      await prisma.reviewAccountAudit.create({ data: { userId: user.id, action: 'blocked_sensitive_action', method: req.method, requestPath: path, statusCode: 403, ipAddress: req.ip, details: JSON.stringify({ role: user.role }) } }).catch(() => undefined);
      return res.status(403).json({ message: 'This action is disabled for Play Store review accounts.' });
    }
    res.set('Cache-Control', 'no-store');
    res.once('finish', () => {
      void prisma.reviewAccountAudit.create({ data: { userId: user.id, action: 'review_request', method: req.method, requestPath: path, statusCode: res.statusCode, ipAddress: req.ip } }).catch(() => undefined);
    });
  }
  if (user.role === 'admin_employee' || user.role === 'employer_employee') {
    if (user.accountStatus !== 'active') return res.status(403).json({ message: 'Account is not active.' });
    try { await adminEmployeeSession(user); }
    catch (error) { return next(error); }
  }
  req.bearerToken = bearer;
  try {
    await applyAdminEmployerAccess(req);
    await applyAdminAssociateAccess(req);
  }
  catch (error) { return next(error); }
  if (req.adminEmployerAccess) {
    res.set('Cache-Control', 'no-store');
    const access = req.adminEmployerAccess;
    res.once('finish', () => {
      console.info('[admin-employer-access]', JSON.stringify({
        actor_id: access.actor_id, employer_id: access.employer_id,
        method: req.method, path: req.originalUrl.split('?')[0], status: res.statusCode,
      }));
    });
  }
  if (req.adminAssociateAccess) {
    res.set('Cache-Control', 'no-store');
    const access = req.adminAssociateAccess;
    res.once('finish', () => {
      console.info('[admin-associate-access]', JSON.stringify({
        actor_id: access.actor_id, associate_id: access.associate_id,
        method: req.method, path: req.originalUrl.split('?')[0], status: res.statusCode,
      }));
    });
  }
  next();
}
