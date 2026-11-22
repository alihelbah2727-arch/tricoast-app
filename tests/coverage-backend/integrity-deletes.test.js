// Data-integrity tests: deletes, lifecycle and lead-to-quote contact sync.
//
// Functions covered:
//   deleteLeadCascade, cleanupInactiveQuotes, processQuoteLifecycle, syncLeadContactToQuotes
// Finding IDs: D8, S9, D18, D34 (and the 60-day / 6-month lifecycle rules of the brief).
//
// Plain English: these functions remove or hide quotes. The tests check who may run
// them, exactly which records are deleted / archived / trashed, that sold, signed,
// locked and paid work is protected, and that re-running is harmless. Where a
// function destroys or rewrites protected business records, the test is written as
// `it.fails('KNOWN BUG ...')` asserting the correct behaviour.
//
// All data is synthetic (example.test, made-up names).
import { describe, expect, it } from 'vitest';
import { daysAgo, setup, staff, useHarness } from './_helpers.js';

useHarness();

const monthsAgo = (n, extraDays = 0) => {
  const d = new Date();
  d.setMonth(d.getMonth() - n);
  d.setDate(d.getDate() - extraDays);
  return d.toISOString();
};

// ─────────────────────────────────────────────────────────────── deleteLeadCascade
describe('deleteLeadCascade', () => {
  const data = () => ({
    Lead: [{ id: 'L1', status: 'Lost' }, { id: 'L2', status: 'Lost' }, { id: 'L3', status: 'New' }],
    Quote: [
      { id: 'q1', lead_id: 'L1', status: 'Draft' },
      { id: 'q2', lead_id: 'L2', status: 'Sent' },
      { id: 'q3', lead_id: 'L3', status: 'Draft' },
    ],
    ServiceLineItem: [{ id: 'sl1', quote_id: 'q1', line_item_name: 'Demo' }],
    QuoteReport: [{ id: 'qr1', quote_id: 'q1', payment_1_amount: 0 }],
  });

  it('data_admin may bulk-delete; only the listed leads and their quotes go', async () => {
    const { env, fn } = await setup('deleteLeadCascade', { user: staff.dataAdmin(), data: data() });
    const res = await fn.call({ lead_ids: ['L1', 'L2', '', 42, '  '] });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ ok: true, lead_ids: ['L1', 'L2'], leads_deleted: 2, quotes_deleted: 2 });
    expect(env.records('Lead').map((l) => l.id)).toEqual(['L3']);
    expect(env.records('Quote').map((q) => q.id)).toEqual(['q3']);
    // The cascade runs as the service role (RLS would otherwise block quote deletes).
    expect(env.writes('Quote').every((w) => w.role === 'service')).toBe(true);
  });

  it.each([['sales_manager', staff.salesManager()], ['finance', staff.finance()], ['rep', staff.rep()]])(
    '%s is refused with 403 and nothing is deleted', async (_n, user) => {
      const { env, fn } = await setup('deleteLeadCascade', { user, data: data() });
      const res = await fn.call({ lead_id: 'L1' });
      expect(res.status).toBe(403);
      expect(env.writes()).toEqual([]);
    },
  );

  it('rejects a call with no usable lead id (400, nothing deleted)', async () => {
    const { env, fn } = await setup('deleteLeadCascade', { user: staff.admin(), data: data() });
    expect((await fn.call({ lead_ids: ['', null] })).status).toBe(400);
    expect((await fn.call({})).status).toBe(400);
    expect(env.writes()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D8: a lead whose (cancelled) quote has verified customer payments is not deleted', async () => {
    const { env, fn } = await setup('deleteLeadCascade', {
      user: staff.admin(),
      data: {
        Lead: [{ id: 'Lp', status: 'Lost' }],
        Quote: [{ id: 'qp', lead_id: 'Lp', status: 'Cancelled', total: 20000 }],
        QuoteReport: [{ quote_id: 'qp', payment_1_amount: 8000, payment_1_verified: true }],
      },
    });
    const res = await fn.call({ lead_id: 'Lp' });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(env.records('Quote').map((q) => q.id)).toEqual(['qp']);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: what a lead delete does to the quote children', () => {
    it('hard-deletes quotes but leaves their line items and payment record behind (orphans)', async () => {
      const { env, fn } = await setup('deleteLeadCascade', { user: staff.admin(), data: data() });
      await fn.call({ lead_id: 'L1' });
      expect(env.records('Quote').find((q) => q.id === 'q1')).toBeUndefined();
      expect(env.records('ServiceLineItem').map((r) => r.quote_id)).toEqual(['q1']);
      expect(env.records('QuoteReport').map((r) => r.quote_id)).toEqual(['q1']);
      // No soft-delete flag anywhere: the rows are gone, not hidden.
      expect(env.writes('Quote').map((w) => w.op)).toEqual(['deleteMany']);
    });
  });
});

// ─────────────────────────────────────────────────────────── cleanupInactiveQuotes
describe('cleanupInactiveQuotes', () => {
  const data = () => ({
    Quote: [
      { id: 'old', quote_number: 'TC-1', status: 'Cancelled', is_active: false, updated_date: daysAgo(31) },
      { id: 'recent', quote_number: 'TC-2', status: 'Cancelled', is_active: false, updated_date: daysAgo(29) },
      { id: 'active', quote_number: 'TC-3', status: 'Sent', is_active: true, updated_date: daysAgo(400) },
    ],
    ServiceLineItem: [{ id: 's-old', quote_id: 'old' }, { id: 's-recent', quote_id: 'recent' }],
    MaterialLineItem: [{ id: 'm-old', quote_id: 'old' }],
    QuoteReport: [{ id: 'r-old', quote_id: 'old', payment_1_amount: 0 }],
  });

  it('an admin run deletes only inactive quotes last touched > 30 days ago, with their lines and report', async () => {
    const { env, fn } = await setup('cleanupInactiveQuotes', { user: staff.admin(), data: data() });
    const res = await fn.call({});
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ success: true, processed: 1, deleted: 1, errors: 0 });
    expect(env.records('Quote').map((q) => q.id).sort()).toEqual(['active', 'recent']);
    expect(env.records('ServiceLineItem').map((r) => r.id)).toEqual(['s-recent']);
    expect(env.records('MaterialLineItem')).toEqual([]);
    expect(env.records('QuoteReport')).toEqual([]);
    // cutoff is ~30 days ago
    expect(Math.abs(Date.parse(res.json.cutoff_date) - Date.parse(daysAgo(30)))).toBeLessThan(2 * 3_600_000); // 30 calendar days (DST may shift an hour)
  });

  it('a non-admin staff login is refused (401) and nothing is deleted', async () => {
    const { env, fn } = await setup('cleanupInactiveQuotes', { user: staff.finance(), data: data() });
    expect((await fn.call({})).status).toBe(401);
    expect(env.writes()).toEqual([]);
  });

  it('a workflow call with the real CLEANUP_SECRET is accepted; a wrong secret is not', async () => {
    const { env, fn } = await setup('cleanupInactiveQuotes', { secrets: { CLEANUP_SECRET: 'long-random-secret' }, data: data() });
    expect((await fn.call({}, { anonymous: true, headers: { Authorization: 'Bearer wrong' } })).status).toBe(401);
    expect(env.writes()).toEqual([]);
    const ok = await fn.call({}, { anonymous: true, headers: { Authorization: 'Bearer long-random-secret' } });
    expect(ok.json.deleted).toBe(1);
  });

  it('re-running immediately is harmless (nothing left to delete)', async () => {
    const { env, fn } = await setup('cleanupInactiveQuotes', { user: staff.admin(), data: data() });
    await fn.call({});
    const before = env.writes().length;
    const again = await fn.call({});
    expect(again.json).toMatchObject({ processed: 0, deleted: 0 });
    expect(env.writes().length).toBe(before);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S9/D18: an inactive Sold Paid in Full job with verified payments is never hard-deleted', async () => {
    const { env, fn } = await setup('cleanupInactiveQuotes', {
      user: staff.admin(),
      data: {
        Quote: [{ id: 'paid', status: 'Sold Paid in Full', is_active: false, contract_value_locked: true, updated_date: daysAgo(60), total: 30000 }],
        QuoteReport: [{ quote_id: 'paid', payment_1_amount: 12000, payment_1_verified: true, payment_2_amount: 12000, payment_2_verified: true, payment_3_amount: 6000, payment_3_verified: true }],
      },
    });
    await fn.call({});
    expect(env.records('Quote').map((q) => q.id)).toEqual(['paid']);
    expect(env.records('QuoteReport')).toHaveLength(1);
  });
});

// ─────────────────────────────────────────────────────────── processQuoteLifecycle
describe('processQuoteLifecycle', () => {
  const run = async (quotes, extra = {}) => {
    const { env, fn } = await setup('processQuoteLifecycle', { user: staff.admin(), data: { Quote: quotes, ...extra } });
    const res = await fn.call({});
    const byId = Object.fromEntries(env.records('Quote').map((q) => [q.id, q]));
    return { env, fn, res, byId };
  };

  it('only admins may run it; others get 403 and nothing changes', async () => {
    const { env, fn } = await setup('processQuoteLifecycle', {
      user: staff.salesManager(),
      data: { Quote: [{ id: 'q', status: 'Sent', created_date: daysAgo(90) }] },
    });
    expect((await fn.call({})).status).toBe(403);
    expect(env.writes()).toEqual([]);
    const anon = await fn.call({}, { anonymous: true });
    expect(anon.status).toBeGreaterThanOrEqual(400);
    expect(env.writes()).toEqual([]);
  });

  it('archives an unsold quote 61 days old (soft flag + activity log), leaves a 59-day-old one alone', async () => {
    const { res, byId, env } = await run([
      { id: 'old', quote_number: 'TC-61', status: 'Sent', created_date: daysAgo(61) },
      { id: 'young', quote_number: 'TC-59', status: 'Sent', created_date: daysAgo(59) },
    ]);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ archived: 1, trashed: 0, restored: 0 });
    expect(byId.old).toMatchObject({ lifecycle_state: 'archived', lifecycle_archived_by: 'system', status: 'Sent' });
    expect(Date.parse(byId.old.lifecycle_archived_at)).toBeGreaterThan(Date.now() - 60_000);
    expect(byId.young.lifecycle_state).toBeUndefined();
    const [log] = env.records('QuoteActivityLog');
    expect(log).toMatchObject({
      quote_id: 'old', quote_number: 'TC-61', action: 'status_changed', actor_email: 'admin@example.test',
      new_value: 'archived:Sent',
    });
    expect(log.description).toMatch(/Auto-archived: unsold after 60 days \(by admin@example\.test\)/);
    // Soft flags only — nothing is deleted.
    expect(env.writes().some((w) => w.op.startsWith('delete'))).toBe(false);
  });

  it('never archives or trashes sold, signed, locked, scheduled or deleted quotes', async () => {
    const old = daysAgo(400);
    const { res, env } = await run([
      { id: 'sold', status: 'Sold', created_date: old },
      { id: 'spif', status: 'Sold Paid in Full', created_date: old },
      { id: 'sold-date', status: 'Cancelled', sold_date: '2025-01-01', created_date: old },
      { id: 'locked', status: 'Sent', contract_value_locked: true, created_date: old },
      { id: 'signed', status: 'Sent', customer_signature: 'data:image/png;base64,AAAA', created_date: old },
      { id: 'rep-signed', status: 'Sent', rep_signature: 'data:image/png;base64,AAAA', created_date: old },
      { id: 'contract', status: 'Sent', signed_contract_url: 'https://fake-files.test/c.pdf', created_date: old },
      { id: 'started', status: 'Sent', job_start_date: '2026-01-10', created_date: old },
      { id: 'deleted', status: 'Sent', is_deleted: true, created_date: old },
    ]);
    expect(res.json).toMatchObject({ archived: 0, trashed: 0 });
    expect(env.writes('Quote')).toEqual([]);
  });

  it('protects an old unsold quote that has a payment record with money on it', async () => {
    const { res, byId } = await run(
      [
        { id: 'paid', status: 'Cancelled', created_date: daysAgo(90) },
        { id: 'zero', status: 'Cancelled', created_date: daysAgo(90) },
      ],
      { QuoteReport: [{ quote_id: 'paid', payment_1_amount: 4000 }, { quote_id: 'zero', payment_1_amount: 0 }] },
    );
    expect(res.json).toMatchObject({ archived: 1, protected: 1 });
    expect(byId.paid.lifecycle_state).toBeUndefined();
    expect(byId.zero.lifecycle_state).toBe('archived');
  });

  it('trashes an unsold quote older than 6 calendar months and clears its archive stamp', async () => {
    const { res, byId, env } = await run([
      { id: 'ancient', status: 'Sent', created_date: monthsAgo(6, 2) },
      { id: 'pre-archived', status: 'Draft', lifecycle_state: 'archived', lifecycle_archived_at: daysAgo(100), lifecycle_archived_by: 'system', created_date: monthsAgo(7) },
      { id: 'five-months', status: 'Sent', created_date: monthsAgo(5) },
    ]);
    expect(res.json).toMatchObject({ trashed: 2 });
    for (const id of ['ancient', 'pre-archived']) {
      expect(byId[id]).toMatchObject({ lifecycle_state: 'trashed', lifecycle_trashed_by: 'system', lifecycle_archived_at: null, lifecycle_archived_by: null });
    }
    expect(byId['five-months'].lifecycle_state).toBe('archived');
    const trashLogs = env.records('QuoteActivityLog').filter((l) => /Auto-trashed: unsold after 6 calendar months/.test(l.description));
    expect(trashLogs.map((l) => l.quote_id).sort()).toEqual(['ancient', 'pre-archived']);
  });

  it('restores a sold quote that is sitting in auto-archive, without touching its business fields', async () => {
    const { res, byId, env } = await run([
      { id: 'sold-arch', status: 'Sold', total: 25000, lifecycle_state: 'archived', lifecycle_archived_at: daysAgo(3), lifecycle_archived_by: 'system', created_date: daysAgo(200) },
    ]);
    expect(res.json).toMatchObject({ restored: 1, archived: 0, trashed: 0 });
    expect(byId['sold-arch']).toMatchObject({ lifecycle_state: 'active', lifecycle_archived_at: null, lifecycle_archived_by: null, status: 'Sold', total: 25000 });
    const [w] = env.writes('Quote');
    expect(Object.keys(w.args[1]).sort()).toEqual(['lifecycle_archived_at', 'lifecycle_archived_by', 'lifecycle_state']);
    expect(env.records('QuoteActivityLog')[0].description).toMatch(/Restored from auto-archive: quote is Sold/);
  });

  it('a reactivated old quote counts its 60 days from the reactivation date', async () => {
    const { res, byId } = await run([
      { id: 'react', status: 'Sent', created_date: daysAgo(120), lifecycle_reactivated_at: daysAgo(10) },
    ]);
    expect(res.json).toMatchObject({ archived: 0, skipped: 1 });
    expect(byId.react.lifecycle_state).toBeUndefined();
  });

  it('is idempotent: a second run changes nothing', async () => {
    const { env, fn } = await run([
      { id: 'a', status: 'Sent', created_date: daysAgo(70) },
      { id: 'b', status: 'Sent', created_date: monthsAgo(8) },
    ]);
    const before = env.writes().length;
    const again = await fn.call({});
    expect(again.json).toMatchObject({ archived: 0, trashed: 0, restored: 0 });
    expect(env.writes().length).toBe(before);
  });

  it('works through more candidates than one batch (25) in a single run', async () => {
    const quotes = Array.from({ length: 27 }, (_, i) => ({ id: `bulk${i}`, status: 'Sent', created_date: daysAgo(70 + i) }));
    const { res, env } = await run(quotes);
    expect(res.json.archived).toBe(27);
    expect(res.json.archive_batches).toBe(2);
    expect(env.records('Quote').every((q) => q.lifecycle_state === 'archived')).toBe(true);
  });

  it('restores and trashes more than one batch in a single run too', async () => {
    const sold = Array.from({ length: 26 }, (_, i) => ({ id: `s${i}`, status: 'Sold', lifecycle_state: 'archived', created_date: daysAgo(300) }));
    const stale = Array.from({ length: 26 }, (_, i) => ({ id: `t${i}`, status: 'Sent', lifecycle_state: 'archived', created_date: monthsAgo(8, i) }));
    const { res, byId } = await run([...sold, ...stale]);
    expect(res.json).toMatchObject({ restored: 26, trashed: 26, restore_batches: 2, trash_batches: 2 });
    expect(byId.s25.lifecycle_state).toBe('active');
    expect(byId.t25.lifecycle_state).toBe('trashed');
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: change orders (AFS add-ons) of a sold job', () => {
    it('a Pending AFS add-on 61 days old is auto-archived even though its parent job is Sold', async () => {
      const { byId } = await run([
        { id: 'parent', status: 'Sold', created_date: daysAgo(90) },
        { id: 'addon', status: 'Pending', parent_quote_id: 'parent', renovation_type: 'AFS Add-on', created_date: daysAgo(61) },
      ]);
      expect(byId.parent.lifecycle_state).toBeUndefined();
      expect(byId.addon.lifecycle_state).toBe('archived');
    });
  });
});

// ─────────────────────────────────────────────────────────── syncLeadContactToQuotes
describe('syncLeadContactToQuotes', () => {
  const lead = (o = {}) => ({
    id: 'lead-1', lead_number: '1042', booking_id: 'BK-77',
    customer_name: 'New Name', phone: '555-0101', email: 'new@example.test',
    address: '9 New St', city: 'Testville', postal_code: 'A1A 1A1', ...o,
  });

  it('copies the lead contact fields to every quote linked by id, lead number or booking id (once each)', async () => {
    const { env, fn } = await setup('syncLeadContactToQuotes', {
      user: staff.rep(),
      data: {
        Lead: [lead()],
        Quote: [
          { id: 'by-id', lead_id: 'lead-1', customer_name: 'Old' },
          { id: 'by-num', lead_id: '1042', customer_name: 'Old' },
          { id: 'by-bk', lead_id: 'BK-77', customer_name: 'Old' },
          { id: 'other', lead_id: 'lead-2', customer_name: 'Someone Else' },
        ],
      },
    });
    const res = await fn.call({ lead_id: 'lead-1' });
    expect(res.json).toEqual({ success: true, updated: 3 });
    const q = Object.fromEntries(env.records('Quote').map((r) => [r.id, r]));
    for (const id of ['by-id', 'by-num', 'by-bk']) {
      expect(q[id]).toMatchObject({
        customer_name: 'New Name', customer_phone: '555-0101', customer_email: 'new@example.test',
        customer_address: '9 New St', customer_city: 'Testville', customer_postal_code: 'A1A 1A1',
      });
    }
    expect(q.other.customer_name).toBe('Someone Else');
    expect(env.writes('Quote')).toHaveLength(3);
  });

  it('only writes the fields the lead actually has (absent fields are not sent)', async () => {
    const { env, fn } = await setup('syncLeadContactToQuotes', {
      user: staff.rep(),
      data: { Lead: [{ id: 'lead-1', customer_name: 'Only Name' }], Quote: [{ id: 'q', lead_id: 'lead-1', customer_phone: '555-0199' }] },
    });
    await fn.call({ lead_id: 'lead-1' });
    expect(env.writes('Quote')[0].args[1]).toEqual({ customer_name: 'Only Name' });
    expect(env.records('Quote')[0].customer_phone).toBe('555-0199');
  });

  it('skips cleanly for a missing lead, a lead with no quotes, and rejects a missing lead_id', async () => {
    const { env, fn } = await setup('syncLeadContactToQuotes', { user: staff.rep(), data: { Lead: [lead()] } });
    expect((await fn.call({})).status).toBe(400);
    expect((await fn.call({ lead_id: 'nope' })).json).toEqual({ skipped: true, reason: 'lead not found' });
    expect((await fn.call({ lead_id: 'lead-1' })).json).toEqual({ updated: 0 });
    expect(env.writes()).toEqual([]);
  });

  it('refuses an anonymous caller without touching quotes', async () => {
    const { env, fn } = await setup('syncLeadContactToQuotes', { data: { Lead: [lead()], Quote: [{ id: 'q', lead_id: 'lead-1' }] } });
    const res = await fn.call({ lead_id: 'lead-1' }, { anonymous: true });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(env.writes()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D34: editing the lead does not rewrite the customer name on a signed, sold contract', async () => {
    const { env, fn } = await setup('syncLeadContactToQuotes', {
      user: staff.rep(),
      data: {
        Lead: [lead()],
        Quote: [{ id: 'sold', lead_id: 'lead-1', status: 'Sold', contract_value_locked: true, customer_signature: 'data:image/png;base64,AAAA', customer_name: 'Signed Name' }],
      },
    });
    await fn.call({ lead_id: 'lead-1' });
    expect(env.records('Quote')[0].customer_name).toBe('Signed Name');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D34: an empty phone on the lead does not blank the phone stored on the quote', async () => {
    const { env, fn } = await setup('syncLeadContactToQuotes', {
      user: staff.rep(),
      data: { Lead: [lead({ phone: '' })], Quote: [{ id: 'q', lead_id: 'lead-1', customer_phone: '555-0199' }] },
    });
    await fn.call({ lead_id: 'lead-1' });
    expect(env.records('Quote')[0].customer_phone).toBe('555-0199');
  });
});
