/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Backend-Adresse, z. B. https://bms-backend-demo.up.railway.app */
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
