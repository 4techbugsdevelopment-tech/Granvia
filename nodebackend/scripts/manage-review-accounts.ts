import 'dotenv/config';
import { z } from 'zod';
import { prisma } from '../src/prisma';
import { hashPassword } from '../src/utils/password';

const role = z.enum(['super_admin', 'admin_employee', 'employer', 'employer_employee', 'guard', 'sub_admin', 'sales_executive', 'operations', 'finance']);
const accountSchema = z.object({
  full_name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(12),
  role,
  mobile: z.string().min(10).optional(),
  profile_type: z.string().optional(),
});

const command = process.argv[2] ?? 'provision';
const targetEmail = process.argv[3]?.trim().toLowerCase();

async function revoke(restore: boolean) {
  if (!targetEmail) throw new Error(`Usage: npm run review:accounts -- ${restore ? 'restore' : 'revoke'} reviewer@example.com`);
  const account = await prisma.user.findUnique({ where: { email: targetEmail } });
  if (!account?.isReviewAccount) throw new Error('Protected review account not found.');
  await prisma.$transaction([
    prisma.user.update({ where: { id: account.id }, data: { reviewRevokedAt: restore ? null : new Date(), accountStatus: restore ? 'active' : 'blocked' } }),
    prisma.personalAccessToken.deleteMany({ where: { tokenableId: account.id } }),
    prisma.reviewAccountAudit.create({ data: { userId: account.id, action: restore ? 'operator_restored' : 'operator_revoked', details: JSON.stringify({ operator: 'deployment_script' }) } }),
  ]);
  console.info(`${targetEmail} ${restore ? 'restored' : 'revoked'}; all sessions were removed.`);
}

async function provision() {
  if (process.env.REVIEW_DATA_MODE !== 'isolated') throw new Error('REVIEW_DATA_MODE must be isolated. Never provision review accounts into the customer database.');
  const raw = process.env.REVIEW_ACCOUNT_CONFIG_JSON;
  if (!raw) throw new Error('Set REVIEW_ACCOUNT_CONFIG_JSON to an array of account objects. Passwords must come from the secret environment, not Git.');
  const accounts = z.array(accountSchema).min(1).parse(JSON.parse(raw));
  for (const input of accounts) {
    const email = input.email.trim().toLowerCase();
    const password = await hashPassword(input.password);
    const user = await prisma.user.upsert({
      where: { email },
      create: { fullName: input.full_name, email, mobile: input.mobile, password, role: input.role, profileType: input.profile_type ?? input.role, accountStatus: 'active', emailVerifiedAt: new Date(), isReviewAccount: true, reviewDataScope: 'isolated_demo' },
      update: { fullName: input.full_name, mobile: input.mobile, password, role: input.role, profileType: input.profile_type ?? input.role, accountStatus: 'active', emailVerifiedAt: new Date(), isReviewAccount: true, reviewDataScope: 'isolated_demo', reviewRevokedAt: null },
    });
    if (input.role === 'employer') {
      await prisma.employerProfile.upsert({ where: { userId: user.id }, create: { userId: user.id, contactPersonName: input.full_name, city: 'Review City', state: 'Delhi', pincode: '110001', profileStatus: 'complete', verificationStatus: 'verified', createdFrom: 'review_seed' }, update: { contactPersonName: input.full_name, profileStatus: 'complete', verificationStatus: 'verified' } });
    }
    if (input.role === 'guard') {
      await prisma.guardProfile.upsert({ where: { userId: user.id }, create: { userId: user.id, fullName: input.full_name, mobile: input.mobile, city: 'Review City', state: 'Delhi', pincode: '110001', verificationStatus: 'verified' }, update: { fullName: input.full_name, mobile: input.mobile, verificationStatus: 'verified' } });
    }
    await prisma.reviewAccountAudit.create({ data: { userId: user.id, action: 'operator_provisioned', details: JSON.stringify({ role: input.role, data_scope: 'isolated_demo' }) } });
    console.info(`Provisioned ${input.role}: ${email}`);
  }
}

async function main() {
  if (command === 'revoke') return revoke(false);
  if (command === 'restore') return revoke(true);
  if (command !== 'provision') throw new Error('Supported commands: provision, revoke, restore.');
  return provision();
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
