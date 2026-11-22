// Functions covered: populateCommissionOnVerification, backfillSoldCommissions,
//   sendConsultantInvoice, sendConsultantBatchInvoice
//   (+ base44/shared/commissionCalc.ts, commissionLock.ts, consultantBillingWindow.ts)
// Finding IDs: M15 ($0 invoices, no reversal, batch ignores pay-week window),
//   M35 (verification ignores the rep's own rate), S10 (no caller check on the
//   automation target), NEW-B3 (auto-written 9% later treated as a finance rate),
//   NEW-B4 (quotes with no rep email can be billed by anyone), NEW-B5 (duplicate
//   batch items double the invoice). Owner rules 9 and 10 (commission rate source,
//   T2S rule, clawback, bill owed vs recorded-paid).
//
// Plain English: when a customer payment is verified, the rep's commission on
// the job is (re)calculated; an admin can backfill $0 commissions on sold jobs;
// a rep "bills" a verified milestone, which emails finance/admin and marks the
// milestone billed so it can't be billed twice. Tests check the amounts, who is
// emailed, the pay-week window, the payout lock, and the refusals.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setup, staff, useHarness } from './_helpers.js';

useHarness();
afterEach(() => vi.useRealTimers());

const quote = (o = {}) => ({
  id: 'q1', quote_number: 'TC-7001', customer_name: 'Test Customer', status: 'Sold',
  subtotal: 20000, total: 22600, renovation_type: '3PC Bathroom',
  sales_rep_email: 'rep@example.test', sales_rep_name: 'Test Rep', ...o,
});
const svc = (o = {}) => ({ quote_id: 'q1', line_item_name: 'Bathroom', total_price: 20000, ...o });

// ---------------------------------------------------- populateCommissionOnVerification
describe('populateCommissionOnVerification', () => {
  const verify = async ({ q = quote(), lines = [svc()], slabs = [], data = {}, old = { payment_1_verified: false }, extra = {} } = {}) => {
    const { env, fn } = await setup('populateCommissionOnVerification', {
      data: { Quote: [q], ServiceLineItem: lines, CommissionSlab: slabs, ...extra },
    });
    const res = await fn.call({
      event: { type: 'update', entity_name: 'QuoteReport', entity_id: 'r1' },
      data: { id: 'r1', quote_id: q.id, payment_1_verified: true, ...data },
      old_data: old,
    });
    return { env, res, q: env.records('Quote').find((x) => x.id === q.id) };
  };

  it('skips payloads with no data and payments that were already verified', async () => {
    const { env, fn } = await setup('populateCommissionOnVerification', { data: { Quote: [quote()] } });
    expect((await fn.call({ event: {} })).json.message).toMatch(/No data/);
    const already = await fn.call({ data: { id: 'r1', quote_id: 'q1', payment_1_verified: true }, old_data: { payment_1_verified: true } });
    expect(already.json.message).toMatch(/No newly verified/);
    expect(env.writes()).toEqual([]);
  });

  it('404 when the quote does not exist', async () => {
    const { res, env } = await verify({ q: quote({ id: 'other' }), data: { quote_id: 'missing' } });
    expect(res.status).toBe(404);
    expect(env.writes()).toEqual([]);
  });

  it('applies the 9% base when finance has not set a rate: $20,000 → $1,800, slab "9%"', async () => {
    const { q, env } = await verify();
    expect(q).toMatchObject({ commission_percent: 9, commission_amount: 1800, commission_slab: '9%' });
    expect(env.writes('Quote')).toHaveLength(1);
    // Verifying a customer payment never marks commission as paid out.
    expect(env.writes('QuoteReport')).toEqual([]);
  });

  it('keeps a finance-set rate: 7% on $20,000 → $1,400 and does not overwrite the percent', async () => {
    const { q, env } = await verify({ q: quote({ commission_percent: 7 }) });
    expect(q).toMatchObject({ commission_percent: 7, commission_amount: 1400, commission_slab: '7%' });
    expect(env.writes('Quote')[0].args[1]).not.toHaveProperty('commission_percent');
  });

  it('writes nothing when the stored commission already matches', async () => {
    const { env } = await verify({ q: quote({ commission_percent: 7, commission_amount: 1400, commission_slab: '7%' }) });
    expect(env.writes('Quote')).toEqual([]);
  });

  it('uses the configured commission slabs when no rate is set', async () => {
    const slabs = [{ min_total: 0, max_total: 15000, rate: 8, sort_order: 1 }, { min_total: 15000.01, max_total: 1e9, rate: 9.5, sort_order: 2 }];
    const { q } = await verify({ slabs });
    expect(q).toMatchObject({ commission_amount: 1900, commission_slab: '9.5%' });
  });

  it('Tub-to-Shower floor applies only to the T2S lines: $5,000 T2S + $5,000 other → $250 + $450', async () => {
    const { q } = await verify({
      q: quote({ subtotal: 10000, renovation_type: 'Tub to Shower Conversion' }),
      lines: [svc({ total_price: 5000 }), svc({ total_price: 5000, source_renovation_type: 'Vanity' })],
    });
    expect(q).toMatchObject({ commission_amount: 700, commission_slab: 'Flat $250 + 9%' });
  });

  it('with no line items falls back to the whole-quote rule (T2S under $9,000 → flat $250)', async () => {
    const t2s = await verify({ q: quote({ subtotal: 8000, renovation_type: 'Tub to Shower Conversion' }), lines: [] });
    expect(t2s.q).toMatchObject({ commission_amount: 250, commission_slab: 'Flat $250' });
    const other = await verify({ q: quote({ subtotal: 12345.67 }), lines: [] });
    expect(other.q).toMatchObject({ commission_amount: 1111.11, commission_slab: '9%' });
  });

  it('acts on payment 2 or 3 being verified too', async () => {
    const { q } = await verify({ data: { payment_1_verified: true, payment_3_verified: true }, old: { payment_1_verified: true } });
    expect(q.commission_amount).toBe(1800);
  });

  it('payout lock: once finance recorded any commission payout, verification leaves commission untouched', async () => {
    const { env, res } = await verify({ data: { payment_2_verified: true, commission_paid_1: 720 }, old: { payment_1_verified: true } });
    expect(res.json.message).toMatch(/locked/);
    expect(env.writes()).toEqual([]);
  });

  // NEW-B3: the 9% "base" written at the first verification
  // (populateCommissionOnVerification/entry.ts:55) is read back at the next
  // verification as if finance had set it (:52), so a slab-based amount
  // computed at P1 is silently replaced with a flat 9% at P2.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-B3: verifying P2 on an unchanged job does not change the commission computed at P1', async () => {
    const slabs = [{ min_total: 0, max_total: 1e9, rate: 8, sort_order: 1 }];
    const { env, fn } = await setup('populateCommissionOnVerification', { data: { Quote: [quote()], ServiceLineItem: [svc()], CommissionSlab: slabs } });
    await fn.call({ data: { id: 'r1', quote_id: 'q1', payment_1_verified: true }, old_data: {} });
    const afterP1 = env.records('Quote')[0].commission_amount;
    expect(afterP1).toBe(1600);
    await fn.call({ data: { id: 'r1', quote_id: 'q1', payment_1_verified: true, payment_2_verified: true }, old_data: { payment_1_verified: true } });
    expect(env.records('Quote')[0].commission_amount).toBe(afterP1);
  });

  // When fixed, change it.fails to it
  it.fails("KNOWN BUG S10: an anonymous caller with a forged 'payment verified' payload cannot rewrite a quote's commission", async () => {
    const { env, fn } = await setup('populateCommissionOnVerification', {
      data: { Quote: [quote({ commission_amount: 0 })], ServiceLineItem: [svc()] },
    });
    await fn.call({ data: { id: 'forged', quote_id: 'q1', payment_1_verified: true }, old_data: {} }, { anonymous: true });
    expect(env.writes('Quote')).toEqual([]);
  });
});

describe('CURRENT BEHAVIOUR — pending owner decision: commission rate source and clawback (owner rules 9, 10)', () => {
  it('M35: the rep\'s own 10% (stored by the Quote Builder as amount/slab only) is overwritten with 9% at verification', async () => {
    const { env, fn } = await setup('populateCommissionOnVerification', {
      users: [staff.rep({ commission_rate: 10 })],
      data: { Quote: [quote({ commission_amount: 2000, commission_slab: '10%' })], ServiceLineItem: [svc()] },
    });
    await fn.call({ data: { id: 'r1', quote_id: 'q1', payment_1_verified: true }, old_data: {} });
    expect(env.records('Quote')[0]).toMatchObject({ commission_amount: 1800, commission_percent: 9, commission_slab: '9%' });
  });

  it('M15: un-verifying a payment (e.g. a bounced cheque) never reverses commission', async () => {
    const { env, fn } = await setup('populateCommissionOnVerification', { data: { Quote: [quote({ commission_amount: 1800, commission_percent: 9, commission_slab: '9%' })] } });
    const res = await fn.call({ data: { id: 'r1', quote_id: 'q1', payment_1_verified: false }, old_data: { payment_1_verified: true } });
    expect(res.json.message).toMatch(/No newly verified/);
    expect(env.records('Quote')[0].commission_amount).toBe(1800);
  });

  it('a finance override of 0% (override flag set) is replaced by the default 9% amount', async () => {
    const { env, fn } = await setup('populateCommissionOnVerification', {
      data: { Quote: [quote({ commission_percent: 0, commission_override_by_finance: true, commission_amount: 0 })], ServiceLineItem: [svc()] },
    });
    await fn.call({ data: { id: 'r1', quote_id: 'q1', payment_1_verified: true }, old_data: {} });
    expect(env.records('Quote')[0]).toMatchObject({ commission_amount: 1800, commission_slab: '9%' });
    expect(env.records('Quote')[0].commission_percent).toBe(0);
  });
});

// ------------------------------------------------------------ backfillSoldCommissions
describe('backfillSoldCommissions', () => {
  const run = async (quotes, extra = {}, user = staff.admin()) => {
    const { env, fn } = await setup('backfillSoldCommissions', { user, data: { Quote: quotes, ...extra } });
    const res = await fn.call({});
    const byId = Object.fromEntries(env.records('Quote').map((q) => [q.id, q]));
    return { env, res, byId };
  };

  it('is admin-only', async () => {
    const { fn } = await setup('backfillSoldCommissions', { user: staff.finance(), data: {} });
    expect((await fn.call({})).status).toBe(403);
    expect((await fn.call({}, { anonymous: true })).status).toBe(401);
  });

  it('fills $0 commissions on sold jobs only, skipping add-ons, priced jobs and jobs with no value', async () => {
    const { res, byId, env } = await run([
      quote({ id: 'zero', commission_amount: 0 }),
      quote({ id: 'paid-in-full', status: 'Sold Paid in Full', subtotal: 10000 }),
      quote({ id: 'finance-rate', commission_percent: 6, subtotal: 10000 }),
      quote({ id: 't2s', subtotal: 8000, renovation_type: 'Tub to Shower Conversion' }),
      quote({ id: 'has-commission', commission_amount: 999 }),
      quote({ id: 'addon', parent_quote_id: 'zero' }),
      quote({ id: 'afs', renovation_type: 'AFS Add-on' }),
      quote({ id: 'no-value', subtotal: 0, total: 0 }),
      quote({ id: 'unsold', status: 'Sent' }),
    ]);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ scanned: 8, updated: 4, skippedAddon: 2, noSubtotal: 1 });
    expect(byId.zero).toMatchObject({ commission_amount: 1800, commission_slab: '9%', commission_percent: 9 });
    expect(byId['paid-in-full']).toMatchObject({ commission_amount: 900, commission_percent: 9 });
    expect(byId['finance-rate']).toMatchObject({ commission_amount: 600, commission_slab: '6%', commission_percent: 6 });
    expect(byId.t2s).toMatchObject({ commission_amount: 250, commission_slab: 'Flat $250' });
    expect(byId['has-commission'].commission_amount).toBe(999);
    for (const id of ['addon', 'afs', 'no-value', 'unsold']) expect(byId[id].commission_amount).toBeUndefined();
    expect(env.writes('Quote').map((w) => w.args[0]).sort()).toEqual(['finance-rate', 'paid-in-full', 't2s', 'zero']);
    expect(res.json.results.map((r) => r.id).sort()).toEqual(['finance-rate', 'paid-in-full', 't2s', 'zero']);
  });

  // NEW-B6: CommissionSlab.list({ sort, limit }) (backfillSoldCommissions/entry.ts:148)
  // returns a cursor PAGE ({ items, ... }), not an array. computeQuoteCommission
  // then spreads the page object and throws; Promise.allSettled (:188) swallows
  // it. Every sold $0 quote that HAS line items is silently skipped.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-B6: a $0 sold quote with line items is backfilled (not silently skipped)', async () => {
    const { res, byId } = await run([quote({ id: 'zero', commission_amount: 0 })], { ServiceLineItem: [svc({ quote_id: 'zero' })] });
    expect(res.json.updated).toBe(1);
    expect(byId.zero.commission_amount).toBe(1800);
  });

  it('NEW-B6 current behaviour: the quote with line items is skipped and the response does not say why', async () => {
    const { res, byId } = await run([quote({ id: 'zero', commission_amount: 0 })], { ServiceLineItem: [svc({ quote_id: 'zero' })] });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ scanned: 1, updated: 0, noSubtotal: 0, results: [] });
    expect(byId.zero.commission_amount).toBe(0);
  });

  it('is idempotent: a second run updates nothing', async () => {
    const { env, fn } = await setup('backfillSoldCommissions', { user: staff.admin(), data: { Quote: [quote({ commission_amount: 0 })] } });
    await fn.call({});
    const second = await fn.call({});
    expect(second.json.updated).toBe(0);
    expect(env.writes('Quote')).toHaveLength(1);
  });
});

// -------------------------------------------------------------- consultant invoices
// Pay weeks are bi-weekly from the default anchor Monday 2026-09-07 (America/Toronto).
const PAY_WEEK_TUESDAY = '2026-09-08T16:00:00Z'; // billing closed
const PAY_WEEK_MONDAY = '2026-09-07T16:00:00Z'; // billing open (deadline day)
const OFF_WEEK_WEDNESDAY = '2026-09-16T16:00:00Z'; // billing open (prep week)
const at = (iso) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(iso)); };

const report = (o = {}) => ({ id: 'r1', quote_id: 'q1', payment_2_verified: true, payment_2_date: '2026-09-01', commission_paid_2: 1234.5, ...o });
const office = [staff.finance(), staff.admin(), staff.scheduling()];

describe('sendConsultantInvoice', () => {
  const bill = async ({ when = OFF_WEEK_WEDNESDAY, r = report(), q = quote(), user = staff.rep({ gst_number: 'GST-TEST-1' }), body = { report_id: 'r1', payment_num: 2 }, users = office, extra = {} } = {}) => {
    at(when);
    const { env, fn } = await setup('sendConsultantInvoice', { user, users, data: { QuoteReport: [r], Quote: [q], ...extra } });
    const res = await fn.call(body);
    return { env, res };
  };

  it('is closed Tuesday–Sunday of a pay week, open on the Monday and all of the off week', async () => {
    const closed = await bill({ when: PAY_WEEK_TUESDAY });
    expect(closed.res.status).toBe(403);
    expect(closed.res.json).toMatchObject({ billing_closed: true });
    expect(closed.res.json.error).toMatch(/reopens Monday, 2026-09-14/);
    expect(closed.env.emails()).toEqual([]);
    expect(closed.env.writes()).toEqual([]);
    expect((await bill({ when: PAY_WEEK_MONDAY })).res.status).toBe(200);
    expect((await bill({ when: OFF_WEEK_WEDNESDAY })).res.status).toBe(200);
  });

  it('the AppSettings anchor flips which week is the pay week', async () => {
    const { res } = await bill({ when: PAY_WEEK_TUESDAY, extra: { AppSettings: [{ key: 'consultant_billing_anchor_monday', value: '2026-09-14' }] } });
    expect(res.status).toBe(200);
  });

  it('rejects a bad payment number, a job of another rep and an unverified payment', async () => {
    expect((await bill({ body: { report_id: 'r1', payment_num: 4 } })).res.status).toBe(400);
    const other = await bill({ q: quote({ sales_rep_email: 'rep2@example.test' }) });
    expect(other.res.status).toBe(403);
    expect(other.env.emails()).toEqual([]);
    const unverified = await bill({ r: report({ payment_2_verified: false }) });
    expect(unverified.res.status).toBe(400);
    expect(unverified.env.writes()).toEqual([]);
  });

  it('emails each finance/admin user plus a copy to the rep, marks the milestone billed, logs and notifies', async () => {
    const { env, res } = await bill();
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ success: true, commission_amount: 1234.5, recipients: ['finance@example.test', 'admin@example.test'] });
    const mails = env.emails();
    expect(mails.map((m) => m.to[0]).sort()).toEqual(['admin@example.test', 'finance@example.test', 'rep@example.test']);
    const toFinance = mails.find((m) => m.to[0] === 'finance@example.test');
    expect(toFinance.subject).toBe('Commission Report — Payment 2 (40% at start) — Quote TC-7001 — Test Customer');
    expect(toFinance.body).toContain('$1,234.50');
    expect(toFinance.body).toContain('GST-TEST-1');
    expect(toFinance.body).toContain('2026-09-01');
    expect(mails.find((m) => m.to[0] === 'rep@example.test').subject).toMatch(/^\[Copy\] /);
    const r = env.records('QuoteReport')[0];
    expect(r.commission_billed_2).toBe(true);
    expect(r.commission_billed_2_date).toBe('2026-09-16T16:00:00.000Z');
    expect(env.records('EmailLog')[0]).toMatchObject({ quote_id: 'q1', recipient_email: 'finance@example.test, admin@example.test', status: 'success' });
    expect(env.records('Notification').map((n) => n.user_email).sort()).toEqual(['admin@example.test', 'finance@example.test']);
  });

  it('is idempotent: an already-billed milestone sends nothing and changes nothing', async () => {
    const { env, res } = await bill({ r: report({ commission_billed_2: true }) });
    expect(res.json).toMatchObject({ success: true, already_billed: true });
    expect(env.emails()).toEqual([]);
    expect(env.writes()).toEqual([]);
  });

  it('falls back to the tech-admin mailbox when there are no finance/admin users', async () => {
    const { env } = await bill({ users: [] });
    expect(env.emails().map((m) => m.to[0]).sort()).toEqual(['rep@example.test', 'techadmin@tricoastrenos.com']);
  });

  // NEW-B4: the ownership check (sendConsultantInvoice/entry.ts:38, batch :184)
  // only runs when the quote has a sales_rep_email. A quote without one can be
  // billed by any logged-in account, under that account's name.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-B4: a subcontractor cannot bill commission on a quote that has no rep email', async () => {
    const { env, res } = await bill({ user: staff.subcontractor(), q: quote({ sales_rep_email: '' }) });
    expect(res.status).toBe(403);
    expect(env.records('QuoteReport')[0].commission_billed_2).toBeUndefined();
  });
});

describe('sendConsultantBatchInvoice', () => {
  const data = () => ({
    Quote: [quote(), quote({ id: 'q2', quote_number: 'TC-7002', customer_name: 'Second Customer' })],
    QuoteReport: [
      report({ id: 'r1', payment_1_verified: true, commission_paid_1: 700 }),
      report({ id: 'r2', quote_id: 'q2', commission_paid_2: 300 }),
    ],
  });
  const batch = async (items, { when = OFF_WEEK_WEDNESDAY, d = data(), user = staff.rep() } = {}) => {
    at(when);
    const { env, fn } = await setup('sendConsultantBatchInvoice', { user, users: office, data: d });
    return { env, res: await fn.call({ items }) };
  };

  it('refuses an empty batch and a batch with nothing billable', async () => {
    expect((await batch([])).res.status).toBe(400);
    const none = await batch([{ report_id: 'r1', payment_num: 3 }, { report_id: 'r1', payment_num: 9 }]);
    expect(none.res.status).toBe(400);
    expect(none.env.emails()).toEqual([]);
  });

  it('bills every verified, unbilled milestone in ONE email per office recipient with a grand total', async () => {
    const { env, res } = await batch([
      { report_id: 'r1', payment_num: 1 },
      { report_id: 'r1', payment_num: 2 },
      { report_id: 'r2', payment_num: 2 },
      { report_id: 'r2', payment_num: 3 }, // not verified: skipped
    ]);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ item_count: 3, grand_total: 2234.5 });
    const toFinance = env.emails().filter((m) => m.to[0] === 'finance@example.test');
    expect(toFinance).toHaveLength(1);
    expect(toFinance[0].body).toContain('$2,234.50');
    expect(toFinance[0].body).toContain('3 payment(s) across 2 job(s)');
    expect(env.emails()).toHaveLength(3); // finance, admin, rep copy
    const reports = Object.fromEntries(env.records('QuoteReport').map((r) => [r.id, r]));
    expect(reports.r1).toMatchObject({ commission_billed_1: true, commission_billed_2: true });
    expect(reports.r2.commission_billed_2).toBe(true);
    expect(reports.r2.commission_billed_3).toBeUndefined();
    expect(env.records('Notification')).toHaveLength(2);
  });

  it('a quote of another rep anywhere in the batch refuses the whole batch before anything is sent', async () => {
    const d = data();
    d.Quote[1].sales_rep_email = 'rep2@example.test';
    const { env, res } = await batch([{ report_id: 'r1', payment_num: 1 }, { report_id: 'r2', payment_num: 2 }], { d });
    expect(res.status).toBe(403);
    expect(res.json.error).toMatch(/TC-7002/);
    expect(env.emails()).toEqual([]);
    expect(env.writes()).toEqual([]);
  });

  // NEW-B5: the same report/milestone listed twice is billed twice in one
  // invoice (no de-duplication of items, entry.ts:171-206).
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-B5: listing the same milestone twice does not double the invoiced commission', async () => {
    const { res } = await batch([{ report_id: 'r1', payment_num: 1 }, { report_id: 'r1', payment_num: 1 }]);
    expect(res.json.grand_total).toBe(700);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG M15: the batch invoice respects the pay-week window like the single invoice (closed on a pay-week Tuesday)', async () => {
    const { res, env } = await batch([{ report_id: 'r1', payment_num: 1 }], { when: PAY_WEEK_TUESDAY });
    expect(res.status).toBe(403);
    expect(env.emails()).toEqual([]);
  });
});

describe('CURRENT BEHAVIOUR — pending owner decision: bill what is owed or what finance recorded as paid (owner rule 10, M15)', () => {
  it('a verified milestone with no payout recorded is billed at $0.00 and marked billed (cannot be billed again)', async () => {
    at(OFF_WEEK_WEDNESDAY);
    const { env, fn } = await setup('sendConsultantInvoice', {
      user: staff.rep(), users: office,
      data: { QuoteReport: [report({ commission_paid_2: undefined })], Quote: [quote({ commission_amount: 1800 })] },
    });
    const res = await fn.call({ report_id: 'r1', payment_num: 2 });
    expect(res.json.commission_amount).toBe(0);
    expect(env.emails()[0].body).toContain('$0.00');
    expect(env.records('QuoteReport')[0].commission_billed_2).toBe(true);
    const again = await fn.call({ report_id: 'r1', payment_num: 2 });
    expect(again.json.already_billed).toBe(true);
  });
});
