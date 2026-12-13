import type { UserRole } from './apiTypes';

export type DesktopPortalMode = 'admin' | 'mobile' | 'employer' | 'sales' | 'subadmin' | 'operations' | 'finance';

const ROLE_PORTALS: Record<UserRole, { mode: DesktopPortalMode; path: string }> = {
  super_admin: { mode: 'admin', path: '/admin' },
  admin_employee: { mode: 'admin', path: '/admin' },
  employer: { mode: 'employer', path: '/employer' },
  employer_employee: { mode: 'employer', path: '/employer' },
  guard: { mode: 'mobile', path: '/guard' },
  sales_executive: { mode: 'sales', path: '/sales' },
  sub_admin: { mode: 'subadmin', path: '/sub-admin' },
  operations: { mode: 'operations', path: '/operations' },
  finance: { mode: 'finance', path: '/finance' },
};

export function desktopPortalForRole(role: string | null | undefined): { mode: DesktopPortalMode; path: string } | null {
  return role && role in ROLE_PORTALS ? ROLE_PORTALS[role as UserRole] : null;
}
