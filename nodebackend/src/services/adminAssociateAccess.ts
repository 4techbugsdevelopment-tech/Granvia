import type { Request } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma';
import { HttpError } from '../utils/http';

export const ADMIN_ASSOCIATE_HEADER = 'x-admin-associate-id';

/** Authenticate the real actor first; the target ID alone never grants access. */
export async function applyAdminAssociateAccess(req: Request) {
  const target = req.header(ADMIN_ASSOCIATE_HEADER);
  if (target === undefined) return;
  const actor = req.user;
  if (actor?.role !== 'super_admin' || actor.accountStatus !== 'active') {
    throw new HttpError(403, 'Only an active Super Admin can manage an associate account directly.');
  }
  const path = req.originalUrl.split('?')[0].replace(/^\/api(?=\/)/, '');
  if (!/^\/(guard|me)(\/|$)/.test(path) && path !== '/auth/me') {
    throw new HttpError(403, 'Associate management access is limited to the associate workspace.');
  }
  const associateId = z.string().uuid().parse(target);
  const associate = await prisma.user.findFirst({
    where: { id: associateId, role: 'guard', accountStatus: { not: 'deleted' } },
  });
  if (!associate) throw new HttpError(404, 'Associate account not found.');
  req.adminAssociateAccess = {
    actor_id: actor.id,
    actor_name: actor.fullName,
    associate_id: associate.id,
    associate_name: associate.fullName,
    associate_status: associate.accountStatus,
  };
  // Retain every existing associate ownership filter and business rule. The
  // managed workspace can still repair inactive/blocked accounts without
  // changing the account's actual saved status.
  req.user = { ...associate, accountStatus: 'active' };
}
