// @vitest-environment jsdom
/**
 * Modules covered: src/lib/AuthContext.jsx, src/lib/LanguageContext.jsx,
 * src/lib/NavigationGuardContext.jsx, src/lib/CommentSidebarContext.jsx,
 * src/lib/PageNotFound.jsx. (NavigationTracker.jsx is NOT covered: it imports
 * '@/pages.config', which Base44 generates at build time and is absent from the
 * repo, so the module cannot be loaded under vitest without app changes.)
 *
 * Finding IDs: S2 (the passcode gate state is read from — and on timeout written
 * to — the user's own record; confirmed browser-side here), S22 (language
 * switch writes only `language` to the profile — pinned).
 *
 * Plain English: the sign-in provider decides whether the app is reachable and
 * who is signed in, picks the inactivity timeout for the user's role
 * (AppSettings override, else admin 120 / finance 60 / rep 30 minutes), stamps
 * presence, and on logout throws away every cached result of the previous user.
 * The language provider shows French only in Quebec. The small contexts manage
 * a navigation guard, the comments sidebar and the 404 page.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, renderHook, act, waitFor, screen, fireEvent } from '@testing-library/react';
import { cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { makeQueryClient } from './g8-helpers.jsx';

const mocks = vi.hoisted(() => ({
  base44: {
    entities: { AppSettings: { filter: vi.fn() } },
    functions: { invoke: vi.fn() },
    auth: { me: vi.fn(), updateMe: vi.fn(), logout: vi.fn(), redirectToLogin: vi.fn() },
    integrations: { Core: { InvokeLLM: vi.fn() } },
    appLogs: { logUserInApp: vi.fn() },
  },
  axiosGet: vi.fn(),
  appParams: { appId: 'app-test', token: 'tok-test' },
  inactivity: { last: null, resetTimer: vi.fn(), clearTimer: vi.fn() },
  currentUser: { user: null, isLoading: false },
}));
vi.mock('@/api/base44Client', () => ({ base44: mocks.base44 }));
vi.mock('@base44/sdk/dist/utils/axios-client', () => ({ createAxiosClient: () => ({ get: mocks.axiosGet }) }));
vi.mock('@/lib/app-params', () => ({ appParams: mocks.appParams }));
vi.mock('@/hooks/useInactivityTimeout', () => ({
  useInactivityTimeout: (opts) => { mocks.inactivity.last = opts; return { resetTimer: mocks.inactivity.resetTimer, clearTimer: mocks.inactivity.clearTimer }; },
}));
vi.mock('@/lib/useCurrentUser', () => ({ useCurrentUser: () => mocks.currentUser }));

import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { LanguageProvider, useLanguage } from '@/lib/LanguageContext';
import { NavigationGuardProvider, useNavigationGuard } from '@/lib/NavigationGuardContext';
import { CommentSidebarProvider, useCommentSidebar } from '@/lib/CommentSidebarContext';
import PageNotFound from '@/lib/PageNotFound';

const B = mocks.base44;
let qc;
const quiet = () => { vi.spyOn(console, 'error').mockImplementation(() => {}); vi.spyOn(console, 'log').mockImplementation(() => {}); };

afterEach(cleanup);
beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
  qc = makeQueryClient();
  mocks.appParams.token = 'tok-test';
  mocks.axiosGet.mockResolvedValue({ id: 'app-test', public_settings: {} });
  B.auth.me.mockResolvedValue({ id: 'u1', email: 'fin@example.test', role: 'finance', passcode_verified: true, first_sign_in_date: '2026-01-01' });
  B.auth.updateMe.mockResolvedValue({});
  B.entities.AppSettings.filter.mockResolvedValue([]);
  B.functions.invoke.mockResolvedValue({});
  B.appLogs.logUserInApp.mockResolvedValue({});
  quiet();
});

const authWrapper = ({ children }) => (
  <QueryClientProvider client={qc}><AuthProvider>{children}</AuthProvider></QueryClientProvider>
);
const renderAuth = async () => {
  const hook = renderHook(() => useAuth(), { wrapper: authWrapper });
  await waitFor(() => expect(hook.result.current.isLoadingPublicSettings).toBe(false));
  await waitFor(() => expect(hook.result.current.isLoadingAuth).toBe(false));
  return hook;
};

describe('AuthProvider: app state and sign-in', () => {
  it('signed-in finance user with default timeouts: authenticated, passcode restored, 60-minute timeout, timer running', async () => {
    const { result } = await renderAuth();
    expect(mocks.axiosGet).toHaveBeenCalledWith('/prod/public-settings/by-id/app-test');
    expect(result.current).toMatchObject({ isAuthenticated: true, authChecked: true, isPasscodeVerified: true, authError: null });
    expect(result.current.user.email).toBe('fin@example.test');
    expect(B.entities.AppSettings.filter).toHaveBeenCalledWith({ key: 'role_session_timeouts' });
    await waitFor(() => expect(mocks.inactivity.last).toMatchObject({ timeoutMs: 60 * 60 * 1000, isEnabled: true }));
    expect(mocks.inactivity.resetTimer).toHaveBeenCalled();
    expect(B.functions.invoke).not.toHaveBeenCalledWith('recordFirstSignIn', {});
    // Presence heartbeat on sign-in.
    expect(B.auth.updateMe).toHaveBeenCalledWith({ last_active_at: expect.any(String) });
  });

  it('AppSettings override wins; a role missing from it uses the "user" entry; first sign-in is recorded', async () => {
    B.entities.AppSettings.filter.mockResolvedValue([{ value: JSON.stringify({ user: 15, admin: 240 }) }]);
    B.auth.me.mockResolvedValue({ id: 'u2', role: 'contract_admin', passcode_verified: false });
    const { result } = await renderAuth();
    await waitFor(() => expect(mocks.inactivity.last.timeoutMs).toBe(15 * 60 * 1000));
    expect(mocks.inactivity.last.isEnabled).toBe(false); // passcode not verified yet
    expect(result.current.isPasscodeVerified).toBe(false);
    expect(B.functions.invoke).toHaveBeenCalledWith('recordFirstSignIn', {});
  });

  it('a corrupt AppSettings value falls back to the built-in table (sales rep "user" = 30 min)', async () => {
    B.entities.AppSettings.filter.mockResolvedValue([{ value: '{oops' }]);
    B.auth.me.mockResolvedValue({ id: 'u3', role: 'user', passcode_verified: true, first_sign_in_date: 'x' });
    await renderAuth();
    await waitFor(() => expect(mocks.inactivity.last.timeoutMs).toBe(30 * 60 * 1000));
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: settings without a "user" entry', () => {
    it('an unlisted role with no "user" fallback gets 60 minutes', async () => {
      B.entities.AppSettings.filter.mockResolvedValue([{ value: JSON.stringify({ admin: 240 }) }]);
      B.auth.me.mockResolvedValue({ id: 'u4', role: 'scheduling', passcode_verified: true, first_sign_in_date: 'x' });
      await renderAuth();
      await waitFor(() => expect(mocks.inactivity.last.timeoutMs).toBe(60 * 60 * 1000));
    });
  });

  it('no token: public visitor, not authenticated, no /me call', async () => {
    mocks.appParams.token = null;
    const { result } = await renderAuth();
    expect(result.current).toMatchObject({ isAuthenticated: false, authChecked: true, user: null });
    expect(B.auth.me).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: 403, data: { extra_data: { reason: 'auth_required' } } }, { type: 'auth_required', message: 'Authentication required' }],
    [{ status: 403, data: { extra_data: { reason: 'user_not_registered' } } }, { type: 'user_not_registered', message: 'User not registered for this app' }],
    [{ status: 403, message: 'Suspended', data: { extra_data: { reason: 'app_suspended' } } }, { type: 'app_suspended', message: 'Suspended' }],
    [{ status: 500 }, { type: 'unknown', message: 'Failed to load app' }],
  ])('public-settings failure %#: maps to the right auth error', async (err, expected) => {
    mocks.axiosGet.mockRejectedValue(err);
    const { result } = await renderAuth();
    expect(result.current.authError).toEqual(expected);
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('an expired token (401 from /me) asks for sign-in; a network error does not set an auth error', async () => {
    B.auth.me.mockRejectedValue({ status: 401 });
    const { result } = await renderAuth();
    expect(result.current.authError).toEqual({ type: 'auth_required', message: 'Authentication required' });
    expect(result.current).toMatchObject({ isAuthenticated: false, isPasscodeVerified: false, authChecked: true });

    B.auth.me.mockRejectedValue(new Error('offline'));
    const r2 = await renderAuth();
    expect(r2.result.current.authError).toBe(null);
  });

  it('S2: an inactivity timeout clears the passcode flag locally AND writes passcode_verified:false to the user record', async () => {
    const { result } = await renderAuth();
    await act(async () => { await mocks.inactivity.last.onTimeout(); });
    expect(result.current.isPasscodeVerified).toBe(false);
    expect(B.auth.updateMe).toHaveBeenCalledWith({ passcode_verified: false });
  });

  it('logout drops every cached query of the previous identity and signs out with a return URL', async () => {
    const { result } = await renderAuth();
    qc.setQueryData(['quotes'], [{ id: 'q1' }]);
    act(() => result.current.logout());
    expect(qc.getQueryData(['quotes'])).toBeUndefined();
    expect(result.current).toMatchObject({ user: null, isAuthenticated: false, isPasscodeVerified: false });
    expect(B.auth.updateMe).toHaveBeenCalledWith({ passcode_verified: false });
    expect(B.auth.logout).toHaveBeenCalledWith(window.location.href);
    expect(mocks.inactivity.clearTimer).toHaveBeenCalled();
    act(() => result.current.logout(false));
    expect(B.auth.logout).toHaveBeenLastCalledWith();
    act(() => result.current.navigateToLogin());
    expect(B.auth.redirectToLogin).toHaveBeenCalledWith(window.location.href);
  });

  it('a tab becoming visible again stamps presence', async () => {
    await renderAuth();
    const before = B.auth.updateMe.mock.calls.filter((c) => c[0].last_active_at).length;
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(B.auth.updateMe.mock.calls.filter((c) => c[0].last_active_at).length).toBe(before + 1);
  });

  it('useAuth outside the provider throws a clear error', () => {
    expect(() => renderHook(() => useAuth())).toThrow('useAuth must be used within an AuthProvider');
  });
});

describe('LanguageProvider', () => {
  // LanguageProvider needs useAuth: wrap it in a real AuthProvider with a mocked /me.
  const langWrapper = ({ children }) => (
    <QueryClientProvider client={qc}><AuthProvider><LanguageProvider>{children}</LanguageProvider></AuthProvider></QueryClientProvider>
  );
  const renderLang = async (user) => {
    B.auth.me.mockResolvedValue({ id: 'u9', first_sign_in_date: 'x', passcode_verified: true, ...user });
    const hook = renderHook(() => useLanguage(), { wrapper: langWrapper });
    await waitFor(() => expect(B.auth.me).toHaveBeenCalled());
    return hook;
  };

  it('a Quebec user with no choice gets French; switching to English saves only { language }', async () => {
    const { result } = await renderLang({ email: 'qc@example.test', region: 'Quebec', language: null });
    await waitFor(() => expect(result.current.lang).toBe('fr'));
    expect(result.current).toMatchObject({ isFrench: true, canUseFrench: true, locale: 'fr-CA' });
    expect(result.current.t('nav.dashboard')).toBe('Tableau de bord');
    expect(result.current.tp('quotes.count', 1)).toBe('1 soumission');
    expect(result.current.tp('quotes.count', 3)).toBe('3 soumissions');
    expect(result.current.statusLabel('Sold')).toBe('Vendu');
    expect(result.current.label('Scope of Work')).toBe('Portée des travaux');
    expect(result.current.missing('nav.dashboard')).toBe(false);
    expect(result.current.missing('no.such.key')).toBe(true);
    expect(localStorage.getItem('ui_lang')).toBe('fr');
    act(() => result.current.setLang('en'));
    expect(result.current.lang).toBe('en');
    expect(B.auth.updateMe).toHaveBeenCalledWith({ language: 'en' });
    expect(result.current.label('Scope of Work')).toBe('Scope of Work');
  });

  it('outside Quebec the interface is always English, even if French is asked for or cached', async () => {
    localStorage.setItem('ui_lang', 'fr');
    const { result } = await renderLang({ email: 'on@example.test', region: 'Ontario', language: 'fr' });
    await waitFor(() => expect(localStorage.getItem('ui_lang')).toBe('en'));
    act(() => result.current.setLang('fr'));
    expect(result.current.lang).toBe('en');
    expect(result.current.canUseFrench).toBe(false);
    expect(result.current.t('nav.dashboard')).toBe('Dashboard');
    expect(result.current.formatCurrency(1234.5)).toBe('$1,234.50');
    expect(result.current.formatPercent(0.13)).toBe('13%');
  });

  it('translateText asks the AI for the target language; blank text or a non-string answer gives null', async () => {
    const { result } = await renderLang({ email: 'qc@example.test', region: 'Quebec' });
    await waitFor(() => expect(result.current.lang).toBe('fr'));
    B.integrations.Core.InvokeLLM.mockResolvedValue('  Bonjour  ');
    expect(await result.current.translateText('Hello')).toBe('Bonjour');
    expect(B.integrations.Core.InvokeLLM.mock.calls[0][0].prompt).toContain('Canadian French (fr-CA)');
    expect(B.integrations.Core.InvokeLLM.mock.calls[0][0].prompt).toMatch(/Hello$/);
    B.integrations.Core.InvokeLLM.mockResolvedValue({ not: 'a string' });
    expect(await result.current.translateText('Hello', 'en')).toBe(null);
    expect(B.integrations.Core.InvokeLLM.mock.calls[1][0].prompt).toContain('into English');
    expect(await result.current.translateText('   ')).toBe(null);
  });

  it('outside the provider useLanguage falls back to English without throwing', async () => {
    const { result } = renderHook(() => useLanguage());
    expect(result.current.lang).toBe('en');
    expect(result.current.t('nav.dashboard')).toBe('Dashboard');
    expect(result.current.tp('quotes.count', 2)).toBe('2 quotes');
    expect(result.current.statusLabel('Sold')).toBe('Sold');
    expect(result.current.formatCurrency(10)).toBe('$10.00');
    expect(result.current.missing()).toBe(false);
    expect(await result.current.translateText('x')).toBe(null);
    expect(result.current.label('X')).toBe('X');
  });
});

describe('NavigationGuardProvider', () => {
  it('allows navigation with no guard; a registered guard decides; unregistering removes it', () => {
    const { result } = renderHook(() => useNavigationGuard(), { wrapper: NavigationGuardProvider });
    expect(result.current.checkGuard('/quotes')).toBe(true);
    const guard = vi.fn((path) => path !== '/leave');
    let unregister;
    act(() => { unregister = result.current.registerGuard(guard); });
    expect(result.current.checkGuard('/leave')).toBe(false);
    expect(result.current.checkGuard('/stay')).toBe(true);
    expect(guard).toHaveBeenCalledWith('/leave');
    act(() => unregister());
    expect(result.current.checkGuard('/leave')).toBe(true);
  });
});

describe('CommentSidebarProvider', () => {
  it('opens on a quote with its label, and closes keeping the last quote', () => {
    const { result } = renderHook(() => useCommentSidebar(), { wrapper: CommentSidebarProvider });
    expect(result.current).toMatchObject({ open: false, quoteId: null, quoteLabel: '' });
    act(() => result.current.openComments('q7', 'Q-7 Test Customer'));
    expect(result.current).toMatchObject({ open: true, quoteId: 'q7', quoteLabel: 'Q-7 Test Customer' });
    act(() => result.current.openComments('q8'));
    expect(result.current.quoteLabel).toBe('');
    act(() => result.current.closeComments());
    expect(result.current).toMatchObject({ open: false, quoteId: 'q8' });
  });
});

describe('PageNotFound', () => {
  const show = () => render(<MemoryRouter initialEntries={['/missing-page']}><PageNotFound /></MemoryRouter>);

  it('names the missing page; the admin note shows only for an admin', () => {
    mocks.currentUser = { user: { role: 'user' }, isLoading: false };
    show();
    expect(screen.getByText('"missing-page"')).toBeTruthy();
    expect(screen.queryByText('Admin Note')).toBe(null);
  });

  it('admin sees the note; while loading it is hidden', () => {
    mocks.currentUser = { user: { role: 'admin' }, isLoading: false };
    const { unmount } = show();
    expect(screen.getByText('Admin Note')).toBeTruthy();
    unmount();
    mocks.currentUser = { user: null, isLoading: true };
    show();
    expect(screen.queryByText('Admin Note')).toBe(null);
    fireEvent.click(screen.getByText('Go Home'));
  });
});
