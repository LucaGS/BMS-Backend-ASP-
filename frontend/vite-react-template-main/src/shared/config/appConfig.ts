/**
 * Adresse des Backends.
 *
 * Kommt zur Build-Zeit aus VITE_API_BASE_URL (Railway-Variable des Frontend-Dienstes,
 * lokal z. B. in .env.local). Ohne Variable gilt:
 *   - `npm run dev` und Tests: lokales Backend auf http://localhost:5290
 *   - Production-Build: das Production-Backend, damit bestehende Deployments ohne
 *     neue Variable unverändert weiterlaufen.
 */
export const PRODUCTION_API_BASE_URL = 'https://spring-boot-production-8988.up.railway.app';
export const DEVELOPMENT_API_BASE_URL = 'http://localhost:5290';

export function resolveApiBaseUrl(configured: string | undefined, isDev: boolean): string {
  const value = configured?.trim();
  if (value) {
    return value.replace(/\/+$/, '');
  }
  return isDev ? DEVELOPMENT_API_BASE_URL : PRODUCTION_API_BASE_URL;
}

export const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL, import.meta.env.DEV);
export const APP_NAME = 'Baum Management System';
export const DEFAULT_LANGUAGE = 'de';
