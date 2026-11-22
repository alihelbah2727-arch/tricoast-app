// Functions covered: changePassword, deleteMyAccount, updateMyProfile, recordFirstSignIn,
//   getStripePublishableKey, createCheckout, getConsultantBillingWindow, getRepConfig,
//   getPublishedVersion, syncWhatsNewFromUpdates, recordAppSession
// Finding IDs: S10 (functions that never check the caller)
// Plain English:
//  - The "my account" functions only ever act on the caller's own User record.
//  - The consultant billing window (commission invoices allowed only on the Monday
//    of a pay week, or any day in the off week) is checked on fixed dates.
//  - getRepConfig hands out any rep's commission rate and pricing flags to anyone,
//    without a login: recorded as a known bug.
//  - App-version tracking keeps one row per user; the What's New sync never posts
//    the same update twice.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setup, staff, useHarness } from './_helpers.js';

useHarness();
afterEach(() => vi.useRealTimers());

describe('changePassword', () => {
  it('validates input, passes the change to the platform, refuses anonymous', async () => {
    const { env, fn } = await setup('changePassword', { user: staff.rep() });
    expect((await fn.call({ current_password: 'x' })).status).toBe(400);
    expect((await fn.call({ current_password: 'oldpass12', new_password: 'short' })).status).toBe(400);
    const ok = await fn.call({ current_password: 'oldpass12', new_password: 'longenough1' });
    expect(ok.status).toBe(200);
    expect(env.calls((e) => e.type === 'auth' && e.op === 'updatePassword')).toHaveLength(1);
    expect((await fn.call({ current_password: 'a', new_password: 'longenough1' }, { anonymous: true })).status).toBe(500);
  });
});

describe('deleteMyAccount / updateMyProfile / recordFirstSignIn', () => {
  const users = () => ({ user: staff.rep(), users: [staff.rep2()] });

  it('deleteMyAccount removes only the caller', async () => {
    const { env, fn } = await setup('deleteMyAccount', users());
    expect((await fn.call({ userId: 'u-rep2' })).status).toBe(200);
    expect(env.records('User').map((u) => u.id)).toEqual(['u-rep2']);
  });

  it('updateMyProfile trims and writes display_name on the caller only, never full_name', async () => {
    const { env, fn } = await setup('updateMyProfile', users());
    expect((await fn.call({ display_name: '   ' })).status).toBe(400);
    const res = await fn.call({ display_name: '  Rep Nick ', full_name: 'Hacked', role: 'admin' });
    expect(res.status).toBe(200);
    const me = env.records('User').find((u) => u.id === 'u-rep');
    expect(me).toMatchObject({ display_name: 'Rep Nick', full_name: 'Test Rep', role: 'user' });
    expect(env.records('User').find((u) => u.id === 'u-rep2').display_name).toBeUndefined();
  });

  it('recordFirstSignIn stamps the first sign-in once and never overwrites it', async () => {
    const { env, fn } = await setup('recordFirstSignIn', users());
    await fn.call({});
    const first = env.records('User').find((u) => u.id === 'u-rep').first_sign_in_date;
    expect(Date.parse(first)).toBeGreaterThan(Date.now() - 60_000);
    await fn.call({});
    expect(env.writes('User')).toHaveLength(1);
    expect((await fn.call({}, { anonymous: true })).status).toBe(500);
  });
});

describe('Stripe: getStripePublishableKey / createCheckout', () => {
  it('publishable key: 500 when unset, returned when set', async () => {
    const a = await setup('getStripePublishableKey');
    expect((await a.fn.call({})).status).toBe(500);
    const b = await setup('getStripePublishableKey', { env: { STRIPE_PUBLISHABLE_KEY: 'pk_test_123' } });
    expect((await b.fn.call({}, { anonymous: true })).json).toEqual({ publishable_key: 'pk_test_123' });
  });

  it('checkout session is tied to the caller email/id and refuses anonymous', async () => {
    const { fn } = await setup('createCheckout', { user: staff.rep(), env: { STRIPE_SECRET_KEY: 'sk_test' } });
    // loadFunction resets the module registry; import the stub instance the function got.
    const { default: Stripe } = await import('npm:stripe@17.7.0');
    Stripe.calls.length = 0;
    Stripe.responses['checkout.sessions.create'] = () => ({ id: 'cs_1', url: 'https://checkout.example.test/cs_1' });
    expect((await fn.call({}, { anonymous: true })).status).toBe(500);
    expect(Stripe.calls).toHaveLength(0);
    const res = await fn.call({}, { headers: { origin: 'https://app.example.test' } });
    expect(res.json).toEqual({ url: 'https://checkout.example.test/cs_1' });
    const args = Stripe.calls[0].args[0];
    expect(args).toMatchObject({ mode: 'subscription', customer_email: 'rep@example.test', metadata: { user_id: 'u-rep' } });
    expect(args.success_url).toBe('https://app.example.test/subscribe?success=true');
    delete Stripe.responses['checkout.sessions.create'];
  });
});

describe('getConsultantBillingWindow (pay-week Monday cutoff)', () => {
  const at = async (iso, anchor = '2026-09-07') => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(iso));
    const { fn } = await setup('getConsultantBillingWindow', {
      user: staff.rep(),
      data: { AppSettings: [{ key: 'consultant_billing_anchor_monday', value: anchor }] },
    });
    return (await fn.call({})).json;
  };

  it('pay-week Monday (Toronto time) is open', async () => {
    // 2026-11-16 is a Monday, 10 weeks after the 2026-09-07 anchor -> pay week
    const r = await at('2026-11-16T15:00:00Z');
    expect(r).toMatchObject({ allowed: true, is_pay_week: true, is_monday: true, current_monday: '2026-11-16' });
  });

  it('pay-week Tuesday is closed and reopens the next Monday', async () => {
    const r = await at('2026-11-17T15:00:00Z');
    expect(r).toMatchObject({ allowed: false, is_pay_week: true, next_allowed_date: '2026-11-23' });
    expect(r.reason).toMatch(/closed/);
  });

  it('Monday 9pm Toronto is still Monday even though UTC is Tuesday', async () => {
    const r = await at('2026-11-17T02:00:00Z');
    expect(r).toMatchObject({ allowed: true, is_monday: true });
  });

  it('off-week is open every day; anchor from AppSettings flips the parity', async () => {
    expect(await at('2026-11-25T15:00:00Z')).toMatchObject({ allowed: true, is_pay_week: false });
    expect(await at('2026-11-17T15:00:00Z', '2026-09-14')).toMatchObject({ allowed: true, is_pay_week: false, anchor: '2026-09-14' });
  });

  it('refuses anonymous', async () => {
    const { fn } = await setup('getConsultantBillingWindow');
    expect((await fn.call({}, { anonymous: true })).status).toBe(500);
  });
});

describe('getRepConfig', () => {
  const env = () => ({ users: [staff.rep({ commission_rate: 10, service_price_adjustment_pct: 5, requires_quote_approval: true })] });

  it('returns the rep pricing config by email (service role)', async () => {
    const { fn } = await setup('getRepConfig', { ...env(), user: staff.salesManager() });
    expect((await fn.call({})).status).toBe(400);
    expect((await fn.call({ email: 'none@example.test' })).json).toEqual({ found: false });
    expect((await fn.call({ email: 'rep@example.test' })).json).toEqual({
      found: true, service_price_adjustment_pct: 5, requires_quote_approval: true, can_bypass_custom_approval: false, commission_rate: 10,
    });
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S10: an anonymous caller cannot read a rep commission rate', async () => {
    const { fn } = await setup('getRepConfig', env());
    const res = await fn.call({ email: 'rep@example.test' }, { anonymous: true });
    expect(res.json?.commission_rate).toBeUndefined();
    expect([401, 403]).toContain(res.status);
  });
});

describe('getPublishedVersion', () => {
  it('reads the live build hash from the published site HTML', async () => {
    const { env, fn } = await setup('getPublishedVersion', { user: staff.rep() });
    env.onFetch('https://tricoast-os.base44.app/', () => ({ body: '<script src="/assets/index-AbC_123.js"></script>' }));
    const res = await fn.call({});
    expect(res.json).toEqual({ version: 'index-AbC_123' });
    expect((await fn.call({}, { anonymous: true })).status).toBe(401);
  });
});

describe('recordAppSession', () => {
  it('creates one row per user and then updates it in place', async () => {
    const { env, fn } = await setup('recordAppSession', { user: staff.rep() });
    expect((await fn.call({})).status).toBe(400);
    const a = await fn.call({ appVersion: 'index-1', appHost: 'tricoast-os.com' });
    expect(a.json).toMatchObject({ ok: true, created: true });
    const b = await fn.call({ appVersion: 'index-2' });
    expect(b.json).toMatchObject({ ok: true, created: false, id: a.json.id });
    const rows = env.records('AppSessionVersion');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ user_email: 'rep@example.test', app_version: 'index-2', user_role: 'user' });
    expect((await fn.call({ appVersion: 'x' }, { anonymous: true })).status).toBe(401);
  });
});

describe('syncWhatsNewFromUpdates', () => {
  it('admin only; mirrors each update log once with cleaned title/summary and role targeting', async () => {
    const data = {
      SystemUpdateLog: [
        { id: 'log1', subject: 'New &amp; improved quotes', message: '<p>Hi team,</p><p>Quotes now save faster.</p>', sent_at: '2026-11-01T00:00:00Z', target_audience: 'roles', target_roles: ['finance'] },
        { id: 'log2', subject: 'Already synced', message: 'x', sent_at: '2026-10-01T00:00:00Z' },
        { id: 'log3', subject: '', message: 'no subject', sent_at: '2026-10-01T00:00:00Z' },
      ],
      WhatsNewFeature: [{ source: 'update_log', source_id: 'log2', title: 'Already synced' }],
    };
    const rep = await setup('syncWhatsNewFromUpdates', { user: staff.rep(), data });
    expect((await rep.fn.call({})).status).toBe(403);

    const { env, fn } = await setup('syncWhatsNewFromUpdates', { user: staff.admin(), data });
    const res = await fn.call({});
    expect(res.json).toMatchObject({ success: true, scanned: 2, created: 1 });
    const created = env.records('WhatsNewFeature').find((f) => f.source_id === 'log1');
    expect(created).toMatchObject({ title: 'New & improved quotes', visible_roles: ['finance'], is_active: true });
    expect(created.description).toContain('Quotes now save faster.');
    // re-run creates nothing
    expect((await fn.call({})).json.created).toBe(0);
    expect(env.records('WhatsNewFeature')).toHaveLength(2);
  });
});

describe('syncWhatsNewFromUpdates summary text', () => {
  // When fixed, change it.fails to it
  // whatsNewSync.ts:39 — the greeting pattern [^.!?]{0,40} is greedy across the comma,
  // so for a short email it swallows the whole first sentence, the remainder is empty,
  // and the code falls back to the full text: "Hi team," is never removed.
  it.fails('KNOWN BUG NEW-ADM-1: the "Hi team," greeting is dropped from a short update summary', async () => {
    const { env, fn } = await setup('syncWhatsNewFromUpdates', {
      user: staff.admin(),
      data: { SystemUpdateLog: [{ id: 'l1', subject: 'S', message: '<p>Hi team,</p><p>Quotes now save faster.</p>', sent_at: '2026-11-01T00:00:00Z' }] },
    });
    await fn.call({});
    expect(env.records('WhatsNewFeature')[0].description).toBe('Quotes now save faster.');
  });
});
