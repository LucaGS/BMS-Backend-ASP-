import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Admin-Oberfläche: nicht in Suchmaschinen, nicht einbettbar.
const securityHeaders = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

// Railway-Domains (*.up.railway.app) plus eigene Domains aus ADMIN_ALLOWED_HOSTS (kommagetrennt).
const allowedHosts = [
  '.up.railway.app',
  ...(process.env.ADMIN_ALLOWED_HOSTS ?? '').split(',').map((h) => h.trim()).filter(Boolean),
];

export default defineConfig({
  plugins: [react()],
  server: { port: 5174, headers: securityHeaders },
  preview: { allowedHosts, headers: securityHeaders },
  test: {
    globals: true,
    environment: 'happy-dom',
    setupFiles: './src/test/setup.ts',
  },
});
