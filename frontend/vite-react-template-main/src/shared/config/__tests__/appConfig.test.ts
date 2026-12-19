import { describe, expect, it } from 'vitest';
import { DEVELOPMENT_API_BASE_URL, PRODUCTION_API_BASE_URL, resolveApiBaseUrl } from '../appConfig';

describe('resolveApiBaseUrl', () => {
  it('nimmt VITE_API_BASE_URL und entfernt den Schrägstrich am Ende', () => {
    expect(resolveApiBaseUrl(' https://bms-backend-demo.up.railway.app/ ', false)).toBe('https://bms-backend-demo.up.railway.app');
  });

  it('fällt in der Entwicklung auf das lokale Backend zurück', () => {
    expect(resolveApiBaseUrl(undefined, true)).toBe(DEVELOPMENT_API_BASE_URL);
    expect(resolveApiBaseUrl('  ', true)).toBe(DEVELOPMENT_API_BASE_URL);
  });

  it('bleibt im Production-Build ohne Variable beim Production-Backend', () => {
    expect(resolveApiBaseUrl(undefined, false)).toBe(PRODUCTION_API_BASE_URL);
  });
});
