import 'dotenv/config';
import { Prisma } from '@prisma/client';
import { prisma } from '../src/prisma';
import { GRANVIA_EMPLOYEE_PERMISSIONS } from '../src/utils/adminEmployeeAccess';
import { hashPassword, verifyPassword } from '../src/utils/password';
import { strongPasswordSchema } from '../src/utils/validation';

type UniversalRole =
  | 'super_admin'
  | 'admin_employee'
  | 'employer'
  | 'employer_employee'
  | 'guard'
  | 'sales_executive'
  | 'sub_admin'
  | 'operations'
  | 'finance';

type Account = {
  role: UniversalRole;
  email: string;
  fullName: string;
  mobile: string;
  portal: string;
};

const envEmail = (name: string, fallback: string) => (process.env[name]?.trim() || fallback).toLowerCase();
const accounts: Account[] = [
  { role: 'super_admin', email: envEmail('UNIVERSAL_SUPER_ADMIN_EMAIL', 'admin@granvia.test'), fullName: 'Universal Super Admin', mobile: '9000000000', portal: '/admin' },
  { role: 'admin_employee', email: envEmail('UNIVERSAL_ADMIN_EMPLOYEE_EMAIL', 'admin.employee@granvia.test'), fullName: 'Universal Admin Employee', mobile: '9000000001', portal: '/admin' },
  { role: 'employer', email: envEmail('UNIVERSAL_EMPLOYER_EMAIL', 'employer@granvia.test'), fullName: 'Universal Employer', mobile: '9000000002', portal: '/employer' },
  { role: 'employer_employee', email: envEmail('UNIVERSAL_EMPLOYER_EMPLOYEE_EMAIL', 'employer.employee@granvia.test'), fullName: 'Universal Employer Employee', mobile: '9000000003', portal: '/employer' },
  { role: 'guard', email: envEmail('UNIVERSAL_GUARD_EMAIL', 'guard@granvia.test'), fullName: 'Universal Associate', mobile: '9000000004', portal: '/guard' },
  { role: 'sales_executive', email: envEmail('UNIVERSAL_SALES_EMAIL', 'sales@granvia.test'), fullName: 'Universal Sales Executive', mobile: '9000000005', portal: '/sales' },
  { role: 'sub_admin', email: envEmail('UNIVERSAL_SUB_ADMIN_EMAIL', 'subadmin@granvia.test'), fullName: 'Universal Sub Admin', mobile: '9000000006', portal: '/sub-admin' },
  { role: 'operations', email: envEmail('UNIVERSAL_OPERATIONS_EMAIL', 'operations@granvia.test'), fullName: 'Universal Operations', mobile: '9000000007', portal: '/operations' },
  { role: 'finance', email: envEmail('UNIVERSAL_FINANCE_EMAIL', 'finance@granvia.test'), fullName: 'Universal Finance', mobile: '9000000008', portal: '/finance' },
];

const apply = process.argv.includes('--apply');
const password = strongPasswordSchema.parse(process.env.UNIVERSAL_LOGIN_PASSWORD ?? '');

async function ensureUser(tx: Prisma.TransactionClient, account: Account, passwordHash: string) {
  const existing = await tx.user.findUnique({ where: { email: account.email } });
  if (existing && existing.role !== account.role) {
    throw new Error(`${account.email} already belongs to role ${existing.role}; expected ${account.role}.`);
  }
  const data = {
    fullName: account.fullName,
    mobile: account.mobile,
    password: passwordHash,
    role: account.role,
    profileType: account.role,
    accountStatus: 'active',
    emailVerifiedAt: new Date(),
    isReviewAccount: false,
    reviewDataScope: null,
    reviewRevokedAt: null,
  };
  return existing
    ? tx.user.update({ where: { id: existing.id }, data })
    : tx.user.create({ data: { ...data, email: account.email } });
}

async function provision() {
  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async tx => {
    const users = new Map<UniversalRole, Awaited<ReturnType<typeof ensureUser>>>();
    for (const account of accounts) users.set(account.role, await ensureUser(tx, account, passwordHash));

    const superAdmin = users.get('super_admin')!;
    const employer = users.get('employer')!;
    const guard = users.get('guard')!;
    const subAdmin = users.get('sub_admin')!;

    await tx.employerProfile.upsert({
      where: { userId: employer.id },
      create: { userId: employer.id, contactPersonName: employer.fullName, city: 'Mumbai', state: 'Maharashtra', pincode: '400001', profileStatus: 'complete', verificationStatus: 'verified', createdFrom: 'super_admin', isAadhaarVerified: false, aadhaarVerificationStatus: 'pending' },
      update: { contactPersonName: employer.fullName, city: 'Mumbai', state: 'Maharashtra', pincode: '400001', profileStatus: 'complete', verificationStatus: 'verified', createdFrom: 'super_admin' },
    });
    let company = await tx.employerCompany.findFirst({ where: { employerUserId: employer.id }, orderBy: { createdAt: 'asc' } });
    if (!company) {
      company = await tx.employerCompany.create({ data: { employerUserId: employer.id, companyName: 'Universal Demo Company', businessType: 'Private Limited', companyEmail: employer.email, companyPhone: employer.mobile, city: 'Mumbai', state: 'Maharashtra', pincode: '400001', verificationStatus: 'verified', accountStatus: 'active' } });
    } else {
      company = await tx.employerCompany.update({ where: { id: company.id }, data: { companyName: 'Universal Demo Company', companyEmail: employer.email, companyPhone: employer.mobile, verificationStatus: 'verified', accountStatus: 'active' } });
    }

    await tx.guardProfile.upsert({
      where: { userId: guard.id },
      create: { userId: guard.id, fullName: guard.fullName, mobile: guard.mobile, city: 'Mumbai', state: 'Maharashtra', pincode: '400001', latitude: 19.076, longitude: 72.8777, skills: JSON.stringify(['Security Operations']), languages: JSON.stringify(['Hindi', 'English']), experience: 'Demo profile', qualification: 'Verified demo account', verificationStatus: 'verified' },
      update: { fullName: guard.fullName, mobile: guard.mobile, city: 'Mumbai', state: 'Maharashtra', pincode: '400001', verificationStatus: 'verified' },
    });

    const subAdminProfile = await tx.subAdminProfile.findFirst({ where: { userId: subAdmin.id } });
    const subAdminProfileData = { userId: subAdmin.id, branchName: 'Universal Branch', registrationNo: 'UNIVERSAL-DEMO', gstNumber: '27AAAAA0000A1Z5', address: 'Mumbai, Maharashtra 400001', contactEmail: subAdmin.email, phone: subAdmin.mobile };
    if (subAdminProfile) await tx.subAdminProfile.update({ where: { id: subAdminProfile.id }, data: subAdminProfileData });
    else await tx.subAdminProfile.create({ data: subAdminProfileData });

    const adminRole = await tx.adminEmployeeRole.upsert({
      where: { ownerUserId_name: { ownerUserId: superAdmin.id, name: 'Universal Full Access' } },
      create: { ownerUserId: superAdmin.id, name: 'Universal Full Access', description: 'Universal live validation account', permissions: JSON.stringify(GRANVIA_EMPLOYEE_PERMISSIONS), status: 'active' },
      update: { description: 'Universal live validation account', permissions: JSON.stringify(GRANVIA_EMPLOYEE_PERMISSIONS), status: 'active' },
    });
    const adminEmployeeUser = users.get('admin_employee')!;
    const adminEmployee = await tx.adminEmployee.upsert({
      where: { userId: adminEmployeeUser.id },
      create: { userId: adminEmployeeUser.id, ownerUserId: superAdmin.id, roleId: adminRole.id },
      update: { ownerUserId: superAdmin.id, roleId: adminRole.id },
    });
    await tx.adminEmployeeCompanyAssignment.upsert({
      where: { employeeId_companyId: { employeeId: adminEmployee.id, companyId: company.id } },
      create: { employeeId: adminEmployee.id, companyId: company.id },
      update: {},
    });
    await tx.adminEmployerAssignment.upsert({
      where: { employeeId_employerUserId: { employeeId: adminEmployee.id, employerUserId: employer.id } },
      create: { employeeId: adminEmployee.id, employerUserId: employer.id },
      update: {},
    });

    const employerRole = await tx.role.upsert({
      where: { code: 'universal_employer_employee' },
      create: { code: 'universal_employer_employee', name: 'Universal Employer Employee', description: 'Universal live validation account', permissions: JSON.stringify(['Company Sales', 'Company HR', 'Company Operations', 'Company Accounts']), status: 'active', createdByUserId: employer.id },
      update: { name: 'Universal Employer Employee', description: 'Universal live validation account', permissions: JSON.stringify(['Company Sales', 'Company HR', 'Company Operations', 'Company Accounts']), status: 'active', createdByUserId: employer.id },
    });
    const employerEmployee = users.get('employer_employee')!;
    await tx.staffMember.upsert({
      where: { userId: employerEmployee.id },
      create: { userId: employerEmployee.id, subAdminUserId: employer.id, employerUserId: employer.id, companyId: company.id, roleId: employerRole.id, name: employerEmployee.fullName, role: employerRole.name, email: employerEmployee.email, mobile: employerEmployee.mobile, status: 'Active' },
      update: { subAdminUserId: employer.id, employerUserId: employer.id, companyId: company.id, roleId: employerRole.id, name: employerEmployee.fullName, role: employerRole.name, email: employerEmployee.email, mobile: employerEmployee.mobile, status: 'Active' },
    });

    await tx.personalAccessToken.deleteMany({ where: { tokenableId: { in: [...users.values()].map(user => user.id) } } });
  }, { timeout: 60_000 });
}

async function audit() {
  const rows = await prisma.user.findMany({ where: { email: { in: accounts.map(account => account.email) } }, orderBy: { email: 'asc' } });
  const byEmail = new Map(rows.map(row => [row.email, row]));
  for (const account of accounts) {
    const row = byEmail.get(account.email);
    const passwordMatches = row ? await verifyPassword(password, row.password) : false;
    console.log(`${account.role}|${account.email}|${account.portal}|${row?.role === account.role && row.accountStatus === 'active' && passwordMatches ? 'ready' : row ? 'mismatch' : 'missing'}`);
  }
}

async function main() {
  if (new Set(accounts.map(account => account.email)).size !== accounts.length) throw new Error('Universal account emails must be unique.');
  if (new Set(accounts.map(account => account.mobile)).size !== accounts.length) throw new Error('Universal account mobiles must be unique.');
  if (apply) await provision();
  else console.log('Dry run: no changes will be written. Use --apply after reviewing the configured database.');
  await audit();
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
