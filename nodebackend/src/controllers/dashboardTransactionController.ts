import { Prisma, type WalletTransaction, type AssociateWalletTransaction } from '@prisma/client';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma';
import { reportDateRange, validateDateOrder } from '../reporting/query';

const querySchema = z.object({
  date_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  date_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  user_type: z.enum(['employer', 'associate']).optional(),
  transaction_type: z.string().trim().max(50).optional(),
  status: z.string().trim().max(50).optional(),
  source: z.string().trim().max(80).optional(),
  employer_id: z.string().uuid().optional(),
  guard_id: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  page_size: z.coerce.number().int().min(5).max(100).default(20),
}).strict();

type DashboardRow = {
  id: string;
  ledger: 'employer_wallet' | 'associate_wallet';
  transaction_type: string;
  amount: string;
  status: string;
  source: string | null;
  purpose: string | null;
  reference_type: string | null;
  reference_id: string | null;
  employer_id: string | null;
  employer_name: string | null;
  related_user_id: string | null;
  related_user_name: string | null;
  related_user_type: 'employer' | 'associate';
  created_at: string;
};

const money = (value: Prisma.Decimal | number | string | null | undefined) => new Prisma.Decimal(value ?? 0).toFixed(2);

function employerWhere(req: Request, query: z.infer<typeof querySchema>): Prisma.WalletTransactionWhereInput {
  const date = reportDateRange(query, 'timestamp');
  const isAdmin = req.user!.role === 'super_admin' || req.user!.role === 'admin_employee';
  const ownerId = isAdmin ? query.employer_id : req.user!.id;
  return {
    ...(ownerId ? { employerUserId: ownerId } : {}),
    ...(query.guard_id ? { guardUserId: query.guard_id } : {}),
    ...(query.user_type === 'employer' ? { guardUserId: null } : {}),
    ...(query.user_type === 'associate' ? { guardUserId: { not: null } } : {}),
    ...(query.transaction_type ? { transactionType: query.transaction_type } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.source ? { source: query.source } : {}),
    ...(Object.keys(date).length ? { createdAt: date } : {}),
  };
}

function associateWhere(query: z.infer<typeof querySchema>): Prisma.AssociateWalletTransactionWhereInput {
  const date = reportDateRange(query, 'timestamp');
  return {
    ...(query.guard_id ? { wallet: { guardUserId: query.guard_id } } : {}),
    ...(query.transaction_type ? { transactionType: query.transaction_type } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.source ? { referenceType: query.source } : {}),
    ...(Object.keys(date).length ? { createdAt: date } : {}),
  };
}

async function userNames(ids: Array<string | null | undefined>) {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!unique.length) return new Map<string, string>();
  const users = await prisma.user.findMany({ where: { id: { in: unique } }, select: { id: true, fullName: true } });
  return new Map(users.map(user => [user.id, user.fullName]));
}

function employerRow(row: WalletTransaction, names: Map<string, string>): DashboardRow {
  const associated = Boolean(row.guardUserId);
  const relatedId = associated ? row.guardUserId : row.employerUserId;
  return {
    id: row.id,
    ledger: 'employer_wallet',
    transaction_type: row.transactionType,
    amount: money(row.amount),
    status: row.status,
    source: row.source,
    purpose: row.purpose,
    reference_type: row.referenceType,
    reference_id: row.referenceId,
    employer_id: row.employerUserId,
    employer_name: row.employerUserId ? names.get(row.employerUserId) ?? null : null,
    related_user_id: relatedId,
    related_user_name: relatedId ? names.get(relatedId) ?? null : null,
    related_user_type: associated ? 'associate' : 'employer',
    created_at: row.createdAt.toISOString(),
  };
}

function associateRow(row: AssociateWalletTransaction & { wallet: { guardUserId: string; user: { fullName: string } } }): DashboardRow {
  return {
    id: row.id,
    ledger: 'associate_wallet',
    transaction_type: row.transactionType,
    amount: money(row.amount),
    status: row.status,
    source: row.referenceType,
    purpose: row.purpose,
    reference_type: row.referenceType,
    reference_id: row.referenceId,
    employer_id: null,
    employer_name: null,
    related_user_id: row.wallet.guardUserId,
    related_user_name: row.wallet.user.fullName,
    related_user_type: 'associate',
    created_at: row.createdAt.toISOString(),
  };
}

async function groupedTotals(where: Prisma.WalletTransactionWhereInput, associate: Prisma.AssociateWalletTransactionWhereInput | null) {
  const [employerGroups, associateGroups] = await Promise.all([
    prisma.walletTransaction.groupBy({ by: ['transactionType'], where, _count: { _all: true }, _sum: { amount: true } }),
    associate
      ? prisma.associateWalletTransaction.groupBy({ by: ['transactionType'], where: associate, _count: { _all: true }, _sum: { amount: true } })
      : Promise.resolve([]),
  ]);
  const byType: Record<string, { count: number; amount: string }> = {};
  for (const group of [...employerGroups, ...associateGroups]) {
    const current = byType[group.transactionType] ?? { count: 0, amount: '0.00' };
    byType[group.transactionType] = {
      count: current.count + group._count._all,
      amount: new Prisma.Decimal(current.amount).add(group._sum.amount ?? 0).toFixed(2),
    };
  }
  return byType;
}

/** Existing wallet ledgers are the only source; this endpoint never creates financial records. */
export async function index(req: Request, res: Response) {
  const query = querySchema.parse(req.query);
  validateDateOrder(query);
  const admin = req.user!.role === 'super_admin' || req.user!.role === 'admin_employee';
  const walletWhere = employerWhere(req, query);
  // Associate ledger entries do not carry an employer key. They are therefore
  // platform-admin only and are excluded whenever an employer filter is used.
  const includeAssociateLedger = admin && query.user_type !== 'employer' && !query.employer_id;
  const associateLedgerWhere = includeAssociateLedger ? associateWhere(query) : null;
  const skip = (query.page - 1) * query.page_size;
  const candidateLimit = Math.min(skip + query.page_size, 10_000);

  const [walletCount, associateCount, walletRows, associateRows, summary] = await Promise.all([
    prisma.walletTransaction.count({ where: walletWhere }),
    associateLedgerWhere ? prisma.associateWalletTransaction.count({ where: associateLedgerWhere }) : Promise.resolve(0),
    prisma.walletTransaction.findMany({ where: walletWhere, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: candidateLimit }),
    associateLedgerWhere
      ? prisma.associateWalletTransaction.findMany({
        where: associateLedgerWhere,
        include: { wallet: { select: { guardUserId: true, user: { select: { fullName: true } } } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: candidateLimit,
      })
      : Promise.resolve([]),
    groupedTotals(walletWhere, associateLedgerWhere),
  ]);
  const names = await userNames(walletRows.flatMap(row => [row.employerUserId, row.guardUserId]));
  const items = [
    ...walletRows.map(row => employerRow(row, names)),
    ...associateRows.map(row => associateRow(row)),
  ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || b.id.localeCompare(a.id))
    .slice(skip, skip + query.page_size);
  const total = walletCount + associateCount;

  return res.json({
    items,
    pagination: { page: query.page, page_size: query.page_size, total, total_pages: Math.ceil(total / query.page_size) },
    summary: { total_transactions: total, by_type: summary },
    filters: { user_types: ['employer', 'associate'], transaction_types: Object.keys(summary).sort() },
  });
}
