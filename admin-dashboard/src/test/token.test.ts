import { describe, expect, it } from 'vitest';
import { decodeToken, hasAdminRole, isExpired } from '../auth/token';
import { DEVELOPMENT_API_BASE_URL, PRODUCTION_API_BASE_URL, resolveApiBaseUrl } from '../config';
import { fakeJwt } from './helpers';

describe('Token', () => {
  it('liest Rolle und Umlaute aus dem Token', () => {
    const claims = decodeToken(fakeJwt({ unique_name: 'Jürgen', role: 'Admin' }));
    expect(claims?.unique_name).toBe('Jürgen');
    expect(hasAdminRole(claims)).toBe(true);
  });

  it('erkennt mehrere Rollen und fehlende Rolle', () => {
    expect(hasAdminRole({ role: ['User', 'Admin'] })).toBe(true);
    expect(hasAdminRole({ role: 'User' })).toBe(false);
    expect(hasAdminRole({})).toBe(false);
    expect(hasAdminRole(decodeToken('kaputt'))).toBe(false);
  });

  it('prüft den Ablauf', () => {
    expect(isExpired({ exp: Date.now() / 1000 + 60 })).toBe(false);
    expect(isExpired({ exp: Date.now() / 1000 - 60 })).toBe(true);
    expect(isExpired({})).toBe(true);
  });
});

describe('VITE_API_BASE_URL', () => {
  it('nutzt die Variable, sonst einen sinnvollen Rückfall', () => {
    expect(resolveApiBaseUrl('https://bms-backend-demo.up.railway.app/', false)).toBe('https://bms-backend-demo.up.railway.app');
    expect(resolveApiBaseUrl(undefined, true)).toBe(DEVELOPMENT_API_BASE_URL);
    expect(resolveApiBaseUrl(undefined, false)).toBe(PRODUCTION_API_BASE_URL);
  });
});
