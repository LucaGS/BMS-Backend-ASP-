import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthContext';
import { RequireAdmin } from '../auth/RequireAdmin';
import { getToken, setToken } from '../auth/token';
import { LoginPage } from '../pages/LoginPage';
import { fakeJwt, jsonResponse } from './helpers';

function renderApp(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <RequireAdmin>
                <h1>Geschützte Übersicht</h1>
              </RequireAdmin>
            }
          />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

async function submitLogin(username = 'luca', password = 'geheim') {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Benutzername'), username);
  await user.type(screen.getByLabelText('Passwort'), password);
  await user.click(screen.getByRole('button', { name: 'Anmelden' }));
}

describe('Guard', () => {
  it('leitet ohne Token zum Login um', () => {
    renderApp('/');
    expect(screen.getByRole('heading', { name: 'BMS Admin' })).toBeInTheDocument();
    expect(screen.queryByText('Geschützte Übersicht')).not.toBeInTheDocument();
  });

  it('leitet mit einem Nutzer-Token ohne Admin-Rolle zum Login um', () => {
    setToken(fakeJwt({ unique_name: 'kontrolleur', role: 'User' }));
    renderApp('/');
    expect(screen.queryByText('Geschützte Übersicht')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Benutzername')).toBeInTheDocument();
  });

  it('weist ein abgelaufenes Admin-Token ab', () => {
    setToken(fakeJwt({ unique_name: 'luca', role: 'Admin', exp: Math.floor(Date.now() / 1000) - 10 }));
    renderApp('/');
    expect(screen.queryByText('Geschützte Übersicht')).not.toBeInTheDocument();
  });

  it('lässt ein gültiges Admin-Token durch', () => {
    setToken(fakeJwt({ unique_name: 'luca', role: 'Admin' }));
    renderApp('/');
    expect(screen.getByText('Geschützte Übersicht')).toBeInTheDocument();
  });
});

describe('Login', () => {
  it('meldet einen Admin an und öffnet das Dashboard', async () => {
    const token = fakeJwt({ unique_name: 'luca', role: 'Admin' });
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/Auth/Login')) return jsonResponse({ token });
      if (url.endsWith('/api/Admin/Me')) return jsonResponse({ id: 1, username: 'luca', email: '', role: 'Admin' });
      return jsonResponse({}, 404);
    });

    renderApp('/login');
    await submitLogin();

    expect(await screen.findByText('Geschützte Übersicht')).toBeInTheDocument();
    expect(getToken()).toBe(token);
    const meCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/api/Admin/Me'));
    expect(new Headers(meCall?.[1]?.headers).get('Authorization')).toBe(`Bearer ${token}`);
  });

  it('lehnt Konten ohne Admin-Rolle ab und speichert kein Token', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ token: fakeJwt({ unique_name: 'k', role: 'User' }) }));

    renderApp('/login');
    await submitLogin('kontrolleur');

    expect(await screen.findByRole('alert')).toHaveTextContent('keine Admin-Rolle');
    expect(getToken()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('meldet ab, wenn das Backend die Admin-Rolle nicht bestätigt (403)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      String(input).endsWith('/api/Auth/Login') ? jsonResponse({ token: fakeJwt({ unique_name: 'alt', role: 'Admin' }) }) : jsonResponse({}, 403),
    );

    renderApp('/login');
    await submitLogin('alt');

    expect(await screen.findByRole('alert')).toHaveTextContent('keine Admin-Rolle');
    await waitFor(() => expect(getToken()).toBeNull());
  });

  it('zeigt falsche Anmeldedaten verständlich an', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Wrong credentials', { status: 400 }));

    renderApp('/login');
    await submitLogin('luca', 'falsch');

    expect(await screen.findByRole('alert')).toHaveTextContent('Benutzername oder Passwort ist falsch.');
  });
});
