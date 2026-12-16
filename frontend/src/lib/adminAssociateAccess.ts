const STORAGE_KEY = 'granvia_admin_associate_id';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Run before AuthProvider makes its first /auth/me request. No token in URLs. */
export function initializeAdminAssociateAccess() {
  if (!/^\/guard(?:\/|$)/.test(window.location.pathname)) {
    sessionStorage.removeItem(STORAGE_KEY);
    return;
  }
  const url = new URL(window.location.href);
  const id = url.searchParams.get('admin_associate');
  if (id !== null) {
    // Invalid targets stay in isolated access mode and fail closed instead of
    // falling through to the Super Admin's own portal.
    sessionStorage.setItem(STORAGE_KEY, UUID.test(id) ? id : 'invalid');
    url.searchParams.delete('admin_associate');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  }
}

export function getAdminAssociateId(): string | null {
  return sessionStorage.getItem(STORAGE_KEY);
}

export function adminAssociateUrl(associateId: string) {
  return `/guard?admin_associate=${encodeURIComponent(associateId)}`;
}

export function exitAdminAssociateAccess() {
  sessionStorage.removeItem(STORAGE_KEY);
  window.location.replace('/admin/guards');
}
