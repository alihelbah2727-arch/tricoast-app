// Backend findings from the code review (TriCoast-OS-Code-Review), run against
// the real function code through the fake Base44 harness.
//
// Convention: a confirmed defect with an unambiguous correct behaviour is written
// as `it.fails('KNOWN BUG <ID>: ...')` asserting the CORRECT behaviour. It passes
// while the bug exists. When the bug is fixed the test starts failing: change
// `it.fails` to `it` then.
//
// All records are synthetic (example.test addresses, made-up names).
import { afterEach, describe, expect, it } from 'vitest';
import { createFakeBase44, deactivate, loadFunction } from './index.js';

afterEach(() => deactivate());

const daysAgo = (n) => new Date(Date.now() - n * 86_400_000).toISOString();

describe('S1 adminUpdateUser', () => {
  const setup = async () => {
    const env = createFakeBase44({
      user: { id: 'sm1', email: 'manager@example.test', role: 'sales_manager', full_name: 'Test Manager' },
    });
    return { env, fn: await loadFunction('adminUpdateUser', env) };
  };

  // when fixed change to it
  it.fails('KNOWN BUG S1: a sales_manager cannot make themselves admin (403, no User.update)', async () => {
    const { env, fn } = await setup();
    const res = await fn.call({ userId: 'sm1', data: { role: 'admin' } });
    expect(res.status).toBe(403);
    expect(env.writes('User')).toEqual([]);
    expect(env.records('User')[0].role).toBe('sales_manager');
  });
});

describe('S5 sendEmail', () => {
  // when fixed change to it
  it.fails('KNOWN BUG S5: an anonymous caller gets 401 and nothing is sent to Resend', async () => {
    const env = createFakeBase44({ secrets: { RESEND_API_KEY: 're_test_key' } });
    const fn = await loadFunction('sendEmail', env);
    const res = await fn.call(
      { to: 'victim@example.test', subject: 'Your invoice', body: 'Pay here: https://phish.example.test', from_name: 'Tri Coast Billing' },
      { anonymous: true },
    );
    expect(env.fetchCalls('https://api.resend.com')).toEqual([]);
    expect(res.status).toBe(401);
  });
});

describe('S6 notifyQuoteSold', () => {
  // when fixed change to it
  it.fails('KNOWN BUG S6: an anonymous call with a real quote id and an attacker address emails no one', async () => {
    const env = createFakeBase44({
      secrets: { RESEND_API_KEY: 're_test_key' },
      users: [{ email: 'finance@example.test', role: 'finance' }, { email: 'admin@example.test', role: 'admin' }],
      data: { Quote: [{ id: 'q-real', quote_number: 'TC-1001', status: 'Sent', customer_email: 'owner@example.test', total: 25000 }] },
    });
    const fn = await loadFunction('notifyQuoteSold', env);
    await fn.call({
      event: { type: 'update', entity_name: 'Quote', entity_id: 'q-real' },
      // A signature makes the function build and attach the signed-contract PDF.
      data: { id: 'q-real', quote_number: 'TC-1001', status: 'Sold', customer_email: 'attacker@evil.example', customer_signature: 'data:image/png;base64,AAAA', total: 25000 },
      old_data: { status: 'Sent' },
    }, { anonymous: true });
    expect(env.emails().flatMap((e) => e.to)).not.toContain('attacker@evil.example');
    expect(env.emails()).toEqual([]);
    expect(env.writes('Quote')).toEqual([]);
  });
});

describe('S3 submitCustomerSignature', () => {
  const setup = async () => {
    const env = createFakeBase44({
      data: { Quote: [{ id: 'q-sign', quote_number: 'TC-2001', status: 'Sent', customer_name: 'Test Customer', total: 12000 }] },
    });
    return { env, fn: await loadFunction('submitCustomerSignature', env) };
  };

  // when fixed change to it
  it.fails('KNOWN BUG S3: signing with only a quote_id (no signing token) is rejected and the quote is not Sold', async () => {
    const { env, fn } = await setup();
    const res = await fn.call({ quote_id: 'q-sign', customer_signature: 'data:image/png;base64,AAAA' }, { anonymous: true });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(env.records('Quote')[0].status).toBe('Sent');
  });

  // when fixed change to it
  it.fails('KNOWN BUG S3: a client-supplied signature date is ignored (server time is recorded)', async () => {
    const { env, fn } = await setup();
    const before = Date.now();
    await fn.call({
      quote_id: 'q-sign',
      customer_signature: 'data:image/png;base64,AAAA',
      customer_signature_date: '2020-01-01T00:00:00.000Z',
    }, { anonymous: true });
    const quote = env.records('Quote')[0];
    const log = env.records('CustomerSignatureLog')[0];
    for (const recorded of [quote.customer_signature_date, log?.customer_signature_date]) {
      expect(recorded).not.toBe('2020-01-01T00:00:00.000Z');
      expect(Date.parse(recorded)).toBeGreaterThanOrEqual(before - 1000);
    }
  });
});

describe('S7 AI calling without login', () => {
  const aiEnv = () => createFakeBase44({
    secrets: { VAPI_API_KEY: 'vapi_test_key', VAPI_ASSISTANT_ID: 'asst_test', VAPI_PHONE_NUMBER_ID: 'phone_test' },
    users: [{ email: 'consultant@example.test', role: 'sales_rep', phone: '+15555550111' }],
    data: {
      Lead: [{ id: 'lead1', first_name: 'Test', last_name: 'Lead', phone: '+15555550100', status: 'New' }],
      AICallQueue: [
        { id: 'aq1', lead_id: 'lead1', status: 'queued', attempts: 0, max_attempts: 3, assigned_to_email: 'consultant@example.test', assigned_to_name: 'Consultant' },
        { id: 'aq2', lead_id: 'lead2', status: 'paused', attempts: 1, max_attempts: 3 },
      ],
    },
  });

  // when fixed change to it
  it.fails('KNOWN BUG S7: startLeadQualificationCall refuses an anonymous caller and never calls Vapi', async () => {
    const env = aiEnv();
    const fn = await loadFunction('startLeadQualificationCall', env);
    const res = await fn.call({ queue_id: 'aq1', force: true }, { anonymous: true });
    expect(env.fetchCalls('https://api.vapi.ai')).toEqual([]);
    expect([401, 403]).toContain(res.status);
  });

  // when fixed change to it
  it.fails('KNOWN BUG S7: clearAICallQueue refuses an anonymous caller and leaves the queue alone', async () => {
    const env = aiEnv();
    const fn = await loadFunction('clearAICallQueue', env);
    const res = await fn.call({}, { anonymous: true });
    expect(env.writes('AICallQueue')).toEqual([]);
    expect(env.fetchCalls('https://api.vapi.ai')).toEqual([]);
    expect([401, 403]).toContain(res.status);
  });
});

describe('D18 cancelQuote', () => {
  // when fixed change to it
  it.fails('KNOWN BUG D18: cancelling a Sold Paid in Full quote is refused and the quote stays sold', async () => {
    const env = createFakeBase44({
      user: { email: 'admin@example.test', role: 'admin' },
      data: {
        Quote: [{ id: 'q-paid', quote_number: 'TC-3001', status: 'Sold Paid in Full', is_active: true, total: 30000, lead_id: 'lead1' }],
        QuoteReport: [{ quote_id: 'q-paid', payment_1_amount: 12000, payment_1_verified: true, payment_2_amount: 12000, payment_2_verified: true, payment_3_amount: 6000, payment_3_verified: true }],
        Lead: [{ id: 'lead1', status: 'Sold' }],
      },
    });
    const fn = await loadFunction('cancelQuote', env);
    const res = await fn.call({ quote_id: 'q-paid', cancellation_reason: 'test' });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(env.records('Quote')[0]).toMatchObject({ status: 'Sold Paid in Full', is_active: true });
  });
});

describe('D8 deleteLeadCascade', () => {
  const data = () => ({
    Lead: [{ id: 'lead-a', status: 'Duplicate' }, { id: 'lead-b', status: 'Sold' }],
    Quote: [
      { id: 'qa1', lead_id: 'lead-a', status: 'Draft' },
      { id: 'qb1', lead_id: 'lead-b', status: 'Sold' },
      { id: 'qb2', lead_id: 'lead-b', status: 'Sent' },
    ],
  });
  const admin = { email: 'admin@example.test', role: 'admin' };

  // Not a bug under standard query semantics: with $in applied, only the deleted
  // lead's quotes go. (Whether the live runtime applies $in inside deleteMany is
  // still a live-test item, see the next test.)
  it('D8: deleting one lead does not delete quotes of other leads', async () => {
    const env = createFakeBase44({ user: admin, data: data() });
    const fn = await loadFunction('deleteLeadCascade', env);
    const res = await fn.call({ lead_id: 'lead-a' });
    expect(res.status).toBe(200);
    expect(env.records('Quote').map((q) => q.id).sort()).toEqual(['qb1', 'qb2']);
    expect(env.records('Lead').map((l) => l.id)).toEqual(['lead-b']);
  });

  // Characterization of the review's worst case: IF the platform ignored $in (as
  // parseOutlookLeadEmail's comment claims it does for filter), this one call
  // would delete every quote and every lead. Passing here documents the blast
  // radius; it does not prove the platform behaves this way.
  it('D8 (risk, needs live test): if $in were ignored, one delete would wipe every quote and lead', async () => {
    const env = createFakeBase44({ user: admin, data: data(), quirks: { ignoreOperators: ['$in'] } });
    const fn = await loadFunction('deleteLeadCascade', env);
    await fn.call({ lead_id: 'lead-a' });
    expect(env.records('Quote')).toEqual([]);
    expect(env.records('Lead')).toEqual([]);
  });

  // when fixed change to it
  it.fails('KNOWN BUG D8: deleting a lead that has a sold quote is refused and the sold quote survives', async () => {
    const env = createFakeBase44({ user: admin, data: data() });
    const fn = await loadFunction('deleteLeadCascade', env);
    const res = await fn.call({ lead_id: 'lead-b' });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(env.records('Quote').map((q) => q.id)).toContain('qb1');
  });
});

describe('M12 autoPopulatePayments', () => {
  const run = async (total) => {
    const env = createFakeBase44({ data: { Quote: [{ id: 'q-m12', total }] } });
    const fn = await loadFunction('autoPopulatePayments', env);
    await fn.call({ quote_id: 'q-m12' });
    const r = env.records('QuoteReport')[0];
    return Math.round((r.payment_1_amount + r.payment_2_amount + r.payment_3_amount) * 100);
  };

  // when fixed change to it
  it.fails('KNOWN BUG M12: a 10000.04 total splits into instalments that sum to exactly 10000.04', async () => {
    expect(await run(10000.04)).toBe(1000004);
  });

  it.fails('KNOWN BUG M12: a 10000.01 total splits into instalments that sum to exactly 10000.01', async () => {
    expect(await run(10000.01)).toBe(1000001);
  });

  it('M12: totals that divide evenly still split 40/40/20 exactly', async () => {
    expect(await run(10000)).toBe(1000000);
  });
});

describe('S9 cleanupInactiveQuotes', () => {
  const setup = async () => {
    const env = createFakeBase44({
      appId: 'public-app-id-123',
      data: {
        Quote: [{ id: 'q-old', status: 'Cancelled', is_active: false, quote_number: 'TC-4001', updated_date: daysAgo(45) }],
        ServiceLineItem: [{ quote_id: 'q-old', name: 'Demo line' }],
        QuoteReport: [{ quote_id: 'q-old', payment_1_amount: 4000 }],
      },
    });
    return { env, fn: await loadFunction('cleanupInactiveQuotes', env) };
  };

  // when fixed change to it
  it.fails('KNOWN BUG S9: a bearer secret equal to the (public) app id is refused and nothing is deleted', async () => {
    const { env, fn } = await setup();
    const res = await fn.call({}, { anonymous: true, headers: { Authorization: 'Bearer public-app-id-123' } });
    expect(res.status).toBe(401);
    expect(env.writes()).toEqual([]);
    expect(env.records('Quote')).toHaveLength(1);
  });

  it('S9: an anonymous caller without the secret is refused', async () => {
    const { env, fn } = await setup();
    const res = await fn.call({}, { anonymous: true });
    expect(res.status).toBe(401);
    expect(env.writes()).toEqual([]);
  });
});
