import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiFetch, ApiError } from '../api/client';
import { AUTH_CHANGED_EVENT, decodeToken, getAdminToken, hasAdminRole, setToken } from './token';

export interface AdminUser {
  id: number;
  username: string;
  email: string;
  role: string;
}

interface AuthState {
  token: string | null;
  username: string;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export const NOT_ADMIN_MESSAGE = 'Dieses Konto hat keine Admin-Rolle.';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() => getAdminToken());

  useEffect(() => {
    const sync = () => setTokenState(getAdminToken());
    window.addEventListener(AUTH_CHANGED_EVENT, sync);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, sync);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    // Gleicher Login wie in der App; Admin ist, wer die Rolle Admin hat.
    let result: { token?: string };
    try {
      result = await apiFetch<{ token?: string }>('/api/Auth/Login', { method: 'POST', json: { username, password, email: '' } });
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) throw new Error('Benutzername oder Passwort ist falsch.');
      throw error;
    }
    const newToken = result.token ?? '';
    if (!hasAdminRole(decodeToken(newToken))) throw new Error(NOT_ADMIN_MESSAGE);

    // Das Backend prüft die Rolle zusätzlich in der Datenbank.
    setToken(newToken);
    try {
      await apiFetch<AdminUser>('/api/Admin/Me');
    } catch (error) {
      setToken(null);
      throw error instanceof ApiError && error.status === 403 ? new Error(NOT_ADMIN_MESSAGE) : error;
    }
  }, []);

  const logout = useCallback(() => setToken(null), []);

  const value = useMemo<AuthState>(
    () => ({ token, username: token ? decodeToken(token)?.unique_name ?? '' : '', login, logout }),
    [token, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth außerhalb von AuthProvider');
  return context;
}
