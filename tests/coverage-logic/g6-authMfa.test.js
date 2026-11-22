// @vitest-environment jsdom
/**
 * Coverage (G6): src/lib/authMfa.js, src/lib/authMfaFlow.js.
 *
 * Findings: none from the review (S-series is about server-side checks). These
 * tests pin the client half of sign-in: the app id is validated before any
 * request, the PKCE verifier/challenge pair is real SHA-256 (RFC 7636 example),
 * tokens never go into the URL, the MFA credential rotates, and SSO is exempt
 * from MFA only for sign-in (not for managing factors).
 *
 * Plain English: these are the rules for how the sign-in screen talks to the
 * login server. They don't decide who is allowed in (the server does), but a
 * mistake here could leak a sign-in code into a link or skip the 2-step check.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const params = vi.hoisted(() => ({ appParams: { appId: '0123456789abcdef01234567' } }));
vi.mock('@/lib/app-params', () => params);
vi.mock('@/api/base44Client', () => ({
  base44: { auth: { setToken: vi.fn(), loginWithProvider: vi.fn(() => 'provider-login') } },
}));

import { base44 } from '@/api/base44Client';
import { loginWithMfa, continueMfa, loginWithSocial, loginWithGoogle } from '@/lib/authMfa';
import {
  MfaError, mfaSession, signInToManageMfa, resumeMfa, loadSignInOptions, signInWithProvider, finishSignIn,
} from '@/lib/authMfaFlow';

const APP = '0123456789abcdef01234567';
let fetchMock;
let assigned;

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

beforeEach(() => {
  params.appParams.appId = APP;
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  assigned = [];
  // jsdom's location.assign is not configurable per-call; replace the whole location.
  vi.spyOn(window, 'location', 'get').mockReturnValue({
    origin: 'https://tricoast-os.com',
    pathname: '/mfa',
    search: '',
    href: 'https://tricoast-os.com/mfa',
    assign: (u) => assigned.push(u),
  });
  sessionStorage.clear();
  base44.auth.setToken.mockClear();
  base44.auth.loginWithProvider.mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('authMfa.loginWithMfa', () => {
  it('posts credentials to the app auth route and stores the access token', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ access_token: 'tok-1' }));
    const r = await loginWithMfa('rep@x.test', 'pw');
    expect(r).toEqual({ access_token: 'tok-1' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`/api/apps/${APP}/auth/login`);
    expect(init).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(init.headers.Authorization).toBeUndefined();
    expect(JSON.parse(init.body)).toEqual({ email: 'rep@x.test', password: 'pw' });
    expect(base44.auth.setToken).toHaveBeenCalledWith('tok-1');
  });
  it('does not set a token when the server asks for MFA', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ mfa_required: true, mfa_session_token: 's1' }));
    await loginWithMfa('rep@x.test', 'pw');
    expect(base44.auth.setToken).not.toHaveBeenCalled();
  });
  it('surfaces the server message, then detail, then a generic one', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { message: 'Bad password' } }, { status: 401 }));
    await expect(loginWithMfa('a', 'b')).rejects.toThrow('Bad password');
    fetchMock.mockResolvedValueOnce(jsonResponse({ detail: 'Locked' }, { status: 423 }));
    await expect(loginWithMfa('a', 'b')).rejects.toThrow('Locked');
    fetchMock.mockResolvedValueOnce(jsonResponse({}, { status: 500 }));
    await expect(loginWithMfa('a', 'b')).rejects.toThrow('Unable to sign in');
  });
  it('refuses an app id that is not 24 hex characters before any request', async () => {
    params.appParams.appId = '../../evil';
    await expect(loginWithMfa('a', 'b')).rejects.toThrow('Invalid app ID');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('authMfa.continueMfa', () => {
  it('sends a S256 challenge with the MFA token, keeps the verifier in sessionStorage, and redirects with the code only', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ code: 'handoff-1' }));
    await continueMfa({ mfa_session_token: 'mfa-tok' }, '/quotes');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`/api/apps/${APP}/auth/mfa/handoff`);
    expect(init.headers.Authorization).toBe('Bearer mfa-tok');
    const verifier = sessionStorage.getItem(`app-mfa-pkce:${APP}`);
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const expected = btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(JSON.parse(init.body).code_challenge).toBe(expected);
    const target = new URL(assigned[0]);
    expect(target.pathname).toBe('/auth/mfa');
    expect(Object.fromEntries(target.searchParams)).toEqual({ app_id: APP, mfa_code: 'handoff-1', from_url: '/quotes' });
    expect(assigned[0]).not.toContain('mfa-tok');
  });
});

describe('authMfa.loginWithSocial / loginWithGoogle', () => {
  it('uses the SDK provider login when MFA is not required', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ auth_config: { mfa_policy: 'optional' } }));
    expect(await loginWithGoogle('/x')).toBe('provider-login');
    expect(base44.auth.loginWithProvider).toHaveBeenCalledWith('google', '/x');
  });
  it('routes to the platform MFA page when MFA is required', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ auth_config: { mfa_policy: 'required' } }));
    await loginWithSocial('microsoft', '/leads');
    expect(Object.fromEntries(new URL(assigned[0]).searchParams)).toEqual({ app_id: APP, oauth_start: 'microsoft', from_url: '/leads' });
  });
  it('fails clearly when sign-in options cannot load', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}, { status: 503 }));
    await expect(loginWithSocial('google', '/')).rejects.toThrow('Unable to load sign-in options');
  });
});

describe('authMfaFlow.MfaError and request', () => {
  it('401 means sign in again; 409 does not', () => {
    expect(new MfaError('x', 401).mustSignInAgain).toBe(true);
    expect(new MfaError('x', 409).mustSignInAgain).toBe(false);
  });
  it('a failed call becomes an MfaError with status and Retry-After seconds', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: { message: 'Too many codes' } }, { status: 429, headers: { 'Retry-After': '30' } }));
    const err = await signInToManageMfa('a@x.test', 'pw').catch((e) => e);
    expect(err).toBeInstanceOf(MfaError);
    expect(err).toMatchObject({ message: 'Too many codes', status: 429, retryAfter: 30 });
    expect(fetchMock.mock.calls[0][1].headers['X-App-Mfa-Action']).toBe('manage');
  });
  it('non-JSON error body gives the generic message and null retryAfter', async () => {
    fetchMock.mockResolvedValue(new Response('<html>', { status: 502 }));
    const err = await signInToManageMfa('a', 'b').catch((e) => e);
    expect(err).toMatchObject({ message: 'Something went wrong. Try again.', status: 502, retryAfter: null });
  });
});

describe('authMfaFlow.mfaSession', () => {
  it('rotates to the management token after each success and stores access tokens', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ mfa_management_token: 'grant-1' }))
      .mockResolvedValueOnce(jsonResponse({ mfa_management_token: 'grant-2', access_token: 'acc' }))
      .mockResolvedValueOnce(jsonResponse({ methods: ['totp'] }));
    const s = mfaSession({ mfa_session_token: 'challenge' });
    await s.verify('123456', 'totp', true);
    await s.removeMethod('sms', '654321', 'totp');
    const status = await s.status();
    expect(status).toEqual({ methods: ['totp'] });
    const calls = fetchMock.mock.calls;
    expect(calls[0][0]).toBe(`/api/apps/${APP}/auth/mfa/verify`);
    expect(calls[0][1].headers.Authorization).toBe('Bearer challenge');
    expect(JSON.parse(calls[0][1].body)).toEqual({ code: '123456', method: 'totp', remember_device: true });
    expect(calls[1][1].headers.Authorization).toBe('Bearer grant-1');
    expect(JSON.parse(calls[1][1].body)).toEqual({ method: 'sms', code: '654321', verification_method: 'totp' });
    expect(calls[2][1]).toMatchObject({ method: 'GET', body: undefined });
    expect(calls[2][1].headers.Authorization).toBe('Bearer grant-2');
    expect(base44.auth.setToken).toHaveBeenCalledWith('acc');
  });
  it('routes every helper to its endpoint with the documented body', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({})));
    const s = mfaSession({ mfa_session_token: 't' });
    await s.sendSignInCode();
    await s.setupAuthenticator();
    await s.confirmAuthenticator('111111');
    await s.sendPhoneCode('+15555550100');
    await s.confirmPhone('222222', true);
    await s.sendProofCode();
    await s.forgetDevices('333333', 'sms');
    const seen = fetchMock.mock.calls.map(([u, i]) => [u.split('/auth/')[1], i.body ? JSON.parse(i.body) : undefined]);
    expect(seen).toEqual([
      ['mfa/resend', undefined],
      ['mfa/totp/setup', {}],
      ['mfa/totp/verify', { code: '111111', remember_device: false }],
      ['mfa/sms/send-code', { phone_number: '+15555550100' }],
      ['mfa/sms/verify', { code: '222222', remember_device: true }],
      ['mfa/sms/send-code', { phone_number: '' }],
      ['mfa/trusted-devices/clear', { code: '333333', method: 'sms' }],
    ]);
  });
});

describe('authMfaFlow.loadSignInOptions / signInWithProvider', () => {
  it('loadSignInOptions throws when the options endpoint fails', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}, { status: 500 }));
    await expect(loadSignInOptions()).rejects.toThrow('Unable to load sign-in options');
  });
  it('MFA not required: plain provider login; SSO sign-in is always exempt', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ auth_config: { mfa_policy: 'required' } }));
    await signInWithProvider('sso', '/');
    expect(base44.auth.loginWithProvider).toHaveBeenCalledWith('sso', '/');
    fetchMock.mockResolvedValue(jsonResponse({ auth_config: {} }));
    await signInWithProvider('google', '/q');
    expect(base44.auth.loginWithProvider).toHaveBeenLastCalledWith('google', '/q');
    expect(assigned).toEqual([]);
  });
  it('MFA required: google goes to /api/apps/auth/login with a PKCE challenge and an absolute return URL', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ auth_config: { mfa_policy: 'required' } }));
    await signInWithProvider('google', '/quotes?tab=sold');
    const u = new URL(assigned[0]);
    expect(u.pathname).toBe('/api/apps/auth/login');
    expect(u.searchParams.get('from_url')).toBe('https://tricoast-os.com/quotes?tab=sold');
    expect(u.searchParams.get('app_id')).toBe(APP);
    expect(u.searchParams.get('app_mfa_return')).toBe('/mfa');
    expect(u.searchParams.get('app_mfa_code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(u.searchParams.has('app_mfa_action')).toBe(false);
    expect(sessionStorage.getItem(`app-mfa-pkce:${APP}`)).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
  it('manage mode with SSO: workspace SSO path omits app_id; plain SSO path keeps it', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ auth_config: { use_workspace_sso: true }, organization_id: 'org9' }));
    await signInWithProvider('sso', '/settings', { manage: true });
    let u = new URL(assigned[0]);
    expect(u.pathname).toBe(`/api/apps/org9/${APP}/auth/sso/login`);
    expect(u.searchParams.has('app_id')).toBe(false);
    expect(u.searchParams.get('app_mfa_action')).toBe('manage');
    fetchMock.mockResolvedValue(jsonResponse({ auth_config: {} }));
    await signInWithProvider('sso', '/settings', { manage: true });
    u = new URL(assigned[1]);
    expect(u.pathname).toBe(`/api/apps/${APP}/auth/sso/login`);
    expect(u.searchParams.get('app_id')).toBe(APP);
    fetchMock.mockResolvedValue(jsonResponse({ auth_config: { mfa_policy: 'required' } }));
    await signInWithProvider('microsoft', '/');
    expect(new URL(assigned[2]).pathname).toBe('/api/apps/auth/microsoft/login');
  });
  it('in-app browsers (LinkedIn/Twitter) hand off to the platform MFA page', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 LinkedInApp');
    fetchMock.mockResolvedValue(jsonResponse({ auth_config: { mfa_policy: 'required' } }));
    await signInWithProvider('google', '/x', { manage: true });
    const u = new URL(assigned[0]);
    expect(u.pathname).toBe('/auth/mfa');
    expect(Object.fromEntries(u.searchParams)).toEqual({ app_id: APP, oauth_start: 'google', from_url: '/x', security: '1' });
  });
});

describe('authMfaFlow.finishSignIn', () => {
  it('a popup posts the token to its opener (same origin only) and closes', () => {
    const postMessage = vi.fn();
    const loc = { origin: 'https://tricoast-os.com', search: '?popup=1', href: '' };
    vi.spyOn(window, 'location', 'get').mockReturnValue(loc);
    window.opener = { postMessage };
    const close = vi.spyOn(window, 'close').mockImplementation(() => {});
    finishSignIn('acc-1', '/quotes');
    expect(postMessage).toHaveBeenCalledWith({ access_token: 'acc-1' }, 'https://tricoast-os.com');
    expect(close).toHaveBeenCalled();
    expect(loc.href).toBe('');
    window.opener = null;
  });
  it('otherwise navigates to the return path', () => {
    const loc = { origin: 'https://tricoast-os.com', search: '', href: '' };
    vi.spyOn(window, 'location', 'get').mockReturnValue(loc);
    finishSignIn('acc-1', '/quotes');
    expect(loc.href).toBe('/quotes');
  });
});

describe('authMfaFlow.resumeMfa', () => {
  it('exchanges the one-time code with the stored verifier, strips it from the URL, and reuses the first exchange', async () => {
    const replace = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {});
    vi.spyOn(window, 'location', 'get').mockReturnValue({ origin: 'https://tricoast-os.com', pathname: '/mfa', search: '?mfa_code=c1&from=x', href: '' });
    sessionStorage.setItem(`app-mfa-pkce:${APP}`, 'verifier-1');
    fetchMock.mockResolvedValue(jsonResponse({ access_token: 'acc-2' }));
    const first = resumeMfa();
    const second = resumeMfa();
    expect(second).toBe(first);
    expect(await first).toEqual({ access_token: 'acc-2' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ code: 'c1', code_verifier: 'verifier-1' });
    expect(replace).toHaveBeenCalledWith(null, '', '/mfa?from=x');
    expect(sessionStorage.getItem(`app-mfa-pkce:${APP}`)).toBeNull();
    expect(base44.auth.setToken).toHaveBeenCalledWith('acc-2');
  });
});
