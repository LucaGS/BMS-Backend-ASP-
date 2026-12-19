/**
 * Das Token liegt nur in sessionStorage: Es verschwindet mit dem Tab und wird
 * nicht mit der normalen App (localStorage, andere Domain) geteilt.
 */
const STORAGE_KEY = 'bms-admin-token';
export const AUTH_CHANGED_EVENT = 'bms-admin-auth-changed';

export interface TokenClaims {
  sub?: string;
  unique_name?: string;
  email?: string;
  role?: string | string[];
  exp?: number;
}

export function getToken(): string | null {
  return sessionStorage.getItem(STORAGE_KEY);
}

export function setToken(token: string | null): void {
  if (token) sessionStorage.setItem(STORAGE_KEY, token);
  else sessionStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
}

/** Liest die Claims, ohne die Signatur zu prüfen. Die echte Prüfung macht das Backend. */
export function decodeToken(token: string): TokenClaims | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const json = decodeURIComponent(
      Array.from(atob(base64), (c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join(''),
    );
    return JSON.parse(json) as TokenClaims;
  } catch {
    return null;
  }
}

export function hasAdminRole(claims: TokenClaims | null): boolean {
  if (!claims) return false;
  const roles = Array.isArray(claims.role) ? claims.role : claims.role ? [claims.role] : [];
  return roles.includes('Admin');
}

export function isExpired(claims: TokenClaims | null, now = Date.now()): boolean {
  return !claims?.exp || claims.exp * 1000 <= now;
}

/** Gültiges, nicht abgelaufenes Admin-Token aus dem Speicher, sonst null. */
export function getAdminToken(): string | null {
  const token = getToken();
  if (!token) return null;
  const claims = decodeToken(token);
  return hasAdminRole(claims) && !isExpired(claims) ? token : null;
}
