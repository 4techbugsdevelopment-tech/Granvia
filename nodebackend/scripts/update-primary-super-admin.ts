import 'dotenv/config';
import { prisma } from '../src/prisma';

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const targetId = process.env.PRIMARY_SUPER_ADMIN_ID?.trim();
const currentEmail = process.env.PRIMARY_SUPER_ADMIN_CURRENT_EMAIL?.trim().toLowerCase();
const nextEmail = (process.env.PRIMARY_SUPER_ADMIN_EMAIL?.trim() || 'admin@granvia.llc').toLowerCase();
const nextName = process.env.PRIMARY_SUPER_ADMIN_NAME?.trim() || 'Gurpreet';

async function main() {
  if (!targetId && !currentEmail) {
    throw new Error('Set PRIMARY_SUPER_ADMIN_ID or PRIMARY_SUPER_ADMIN_CURRENT_EMAIL to identify the existing account safely.');
  }
  const account = await prisma.user.findFirst({
    where: { role: 'super_admin', ...(targetId ? { id: targetId } : { email: currentEmail }) },
    select: { id: true, fullName: true, email: true, role: true, accountStatus: true },
  });
  if (!account) throw new Error('The selected Super Admin account was not found.');
  const conflict = await prisma.user.findFirst({ where: { email: nextEmail, NOT: { id: account.id } }, select: { id: true, role: true } });
  if (conflict) throw new Error(`Email ${nextEmail} is already used by account ${conflict.id} (${conflict.role}).`);

  console.info(JSON.stringify({ mode: dryRun ? 'dry-run' : 'update', before: account, after: { ...account, fullName: nextName, email: nextEmail } }, null, 2));
  if (dryRun) return;
  await prisma.$transaction(async tx => {
    await tx.user.update({ where: { id: account.id }, data: { fullName: nextName, email: nextEmail } });
    await tx.personalAccessToken.deleteMany({ where: { tokenableId: account.id } });
  });
  console.info('Primary Super Admin identity updated. The password and account ID were preserved; existing sessions were revoked.');
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
