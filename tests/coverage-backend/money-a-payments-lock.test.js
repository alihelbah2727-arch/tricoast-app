// Payment schedule and contract value lock: business-logic tests.
//
// Functions covered: autoPopulatePayments, lockContractValue,
//   enforceContractValueLock, correctContractValue, reconcileContractValueLocks
//   (and base44/shared/contractLock.ts through them).
// Finding IDs: M12 (rounding), M8 (single payment for Tile), D13/D22 (duplicate
//   payment records deleted), D32 (lock accepts anonymous callers and takes the
//   audit name from the request), M31 (reconciliation mismatch = tax), D15.
//
// Plain English: when a job is sold the system writes the payment schedule
// (40/40/20, or one payment for add-ons and Tile Install) and freezes the agreed
// contract value. These tests check the amounts written, that real payment data
// is never overwritten, that the frozen value is restored when something
// overwrites it, that only authorised staff can correct it (with a reason and
// an audit trail), and that the bulk "reconcile old contracts" tool locks each
// sold or signed contract at its recorded value.
// Synthetic data only.
import { describe, expect, it } from 'vitest';
import { setup, staff, useHarness } from './_helpers.js';

useHarness();

// ---------------------------------------------------------------- payments
describe('autoPopulatePayments', () => {
  const run = async (quote, extra = {}) => {
    const { env, fn } = await setup('autoPopulatePayments', { data: { Quote: [quote], ...extra } });
    const res = await fn.call({ quote_id: quote.id }, { anonymous: true });
    return { env, res };
  };

  it('creates one 40/40/20 payment record for a standard sold job', async () => {
    const { env, res } = await run({ id: 'q1', total: 25000, lead_id: 'L1', renovation_type: '3PC Bathroom' });
    expect(res.json).toMatchObject({ success: true, populated: true, payment1: 10000, payment2: 10000, payment3: 5000 });
    expect(env.records('QuoteReport')).toEqual([
      expect.objectContaining({ quote_id: 'q1', lead_id: 'L1', payment_1_amount: 10000, payment_2_amount: 10000, payment_3_amount: 5000 }),
    ]);
  });

  it('Tile Install and add-ons get a single payment of the full value', async () => {
    const tile = await run({ id: 'qt', total: 4321.5, renovation_type: 'Tile Install' });
    expect(tile.env.records('QuoteReport')[0]).toMatchObject({ payment_1_amount: 4321.5, payment_2_amount: 0, payment_3_amount: 0 });
    const addon = await run({ id: 'qa', total: 1130, parent_quote_id: 'qp', renovation_type: 'AFS Add-on' });
    expect(addon.env.records('QuoteReport')[0]).toMatchObject({ payment_1_amount: 1130, payment_2_amount: 0, payment_3_amount: 0 });
  });

  it('accepts the workflow payload shapes (event.entity_id, data.id, args.quote_id)', async () => {
    for (const body of [{ event: { entity_id: 'q1' } }, { data: { id: 'q1' } }, { args: { quote_id: 'q1' } }, { data: [{ id: 'q1' }] }]) {
      const { env, fn } = await setup('autoPopulatePayments', { data: { Quote: [{ id: 'q1', total: 100 }] } });
      const res = await fn.call(body, { anonymous: true });
      expect(res.status).toBe(200);
      expect(env.records('QuoteReport')[0].payment_1_amount).toBe(40);
    }
  });

  it('refuses a missing id (400) and an unknown quote (404) without writing', async () => {
    const { env, fn } = await setup('autoPopulatePayments');
    expect((await fn.call({}, { anonymous: true })).status).toBe(400);
    expect((await fn.call('not json', { anonymous: true, rawBody: '{{' })).status).toBe(400);
    expect((await fn.call({ quote_id: 'nope' }, { anonymous: true })).status).toBe(404);
    expect(env.writes()).toEqual([]);
  });

  it('does not create a zero-value schedule while the total is unknown', async () => {
    const { env, res } = await run({ id: 'q0', total: 0 });
    expect(res.json).toMatchObject({ populated: false, skipped: expect.stringMatching(/total is 0/) });
    expect(env.records('QuoteReport')).toEqual([]);
  });

  it('fills an existing empty report in place, and never overwrites amounts already set', async () => {
    const empty = await run({ id: 'q1', total: 1000 }, { QuoteReport: [{ id: 'r1', quote_id: 'q1', payment_1_amount: 0 }] });
    expect(empty.env.records('QuoteReport')).toEqual([expect.objectContaining({ id: 'r1', payment_1_amount: 400, payment_2_amount: 400, payment_3_amount: 200 })]);

    const set = await run({ id: 'q1', total: 99999 }, { QuoteReport: [{ id: 'r1', quote_id: 'q1', payment_1_amount: 5000, payment_2_amount: 3000, payment_3_amount: 2000 }] });
    expect(set.res.json).toMatchObject({ populated: false, skipped: 'amounts already set' });
    expect(set.env.writes()).toEqual([]);
    expect(set.env.records('QuoteReport')[0]).toMatchObject({ payment_1_amount: 5000, payment_2_amount: 3000, payment_3_amount: 2000 });
  });

  it('an existing empty report on a $0 quote is left for a later run', async () => {
    const { env, res } = await run({ id: 'q1', total: 0 }, { QuoteReport: [{ id: 'r1', quote_id: 'q1' }] });
    expect(res.json.skipped).toMatch(/left for a later run/);
    expect(env.writes()).toEqual([]);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: duplicate payment records (D13 / D22)', () => {
    // The function keeps the report with the "most data" and HARD-DELETES the
    // others. The review (D13, D22) says payment records must never be
    // auto-deleted; the fix is create-or-update by quote id. Characterised here.
    it('keeps the verified report and hard-deletes the other copies', async () => {
      const { env } = await run({ id: 'q1', total: 1000 }, {
        QuoteReport: [
          { id: 'r-empty', quote_id: 'q1' },
          { id: 'r-real', quote_id: 'q1', payment_1_amount: 400, payment_1_verified: true, payment_1_date: '2026-10-01' },
          { id: 'r-other', quote_id: 'q1', payment_2_amount: 400 },
        ],
      });
      expect(env.records('QuoteReport').map((r) => r.id)).toEqual(['r-real']);
      expect(env.writes('QuoteReport').filter((w) => w.op === 'delete').map((w) => w.args[0]).sort()).toEqual(['r-empty', 'r-other']);
    });

    it('D22: a forged report with more "data" wins and the genuine finance record is deleted', async () => {
      const { env } = await run({ id: 'q1', total: 1000 }, {
        QuoteReport: [
          { id: 'r-finance', quote_id: 'q1', payment_1_amount: 400, payment_2_amount: 400, payment_3_amount: 200 },
          { id: 'r-forged', quote_id: 'q1', payment_1_verified: true, payment_2_verified: true, payment_1_amount: 1 },
        ],
      });
      expect(env.records('QuoteReport').map((r) => r.id)).toEqual(['r-forged']);
    });
  });
});

// ---------------------------------------------------------------- lock
const soldQuote = (o = {}) => ({
  id: 'q-sold',
  quote_number: 'TC-5001',
  customer_name: 'Test Customer',
  status: 'Sold',
  service_total: 10000,
  material_total: 0,
  management_fee: 0,
  condo_charge: 0,
  subtotal: 10000,
  tax_rate: 13,
  tax_amount: 1300,
  total: 11300,
  ...o,
});
const services = [{ quote_id: 'q-sold', line_item_name: 'Demolition', service_type: 'Labour', unit_price: 10000, quantity: 1, total_price: 10000 }];

describe('lockContractValue', () => {
  it('locks a sold quote at its recorded values, flags the quote and writes an audit entry', async () => {
    const { env, fn } = await setup('lockContractValue', {
      user: staff.finance(),
      data: { Quote: [soldQuote()], ServiceLineItem: services },
    });
    const res = await fn.call({ quote_id: 'q-sold' });
    expect(res.json).toMatchObject({ locked: true, total: 11300, reconciliation_status: 'matched' });
    const lock = env.records('ContractValueLock')[0];
    expect(lock).toMatchObject({
      quote_id: 'q-sold',
      locked_by: 'finance@example.test',
      locked_by_name: 'Test Finance',
      locked_trigger: 'sold',
      original: { service_total: 10000, subtotal: 10000, tax_amount: 1300, total: 11300, material_total: 0, management_fee: 0, condo_charge: 0 },
      settings: expect.objectContaining({ tax_rate: 13 }),
      corrections: [],
    });
    expect(lock.scope.service_lines).toEqual([expect.objectContaining({ name: 'Demolition', unit_price: 10000, total_price: 10000 })]);
    expect(env.records('Quote')[0]).toMatchObject({ contract_value_locked: true, contract_value_lock_id: lock.id, contract_value_lock_trigger: 'sold' });
    expect(env.records('QuoteActivityLog')[0]).toMatchObject({ action: 'contract_value_locked', description: expect.stringContaining('$11300') });
  });

  it('a signed (not yet Sold) quote locks with trigger "signed"; an unsigned Sent quote is not locked', async () => {
    const signed = await setup('lockContractValue', { data: { Quote: [soldQuote({ status: 'Sent', customer_signature: 'data:image/png;base64,AAAA' })] } });
    const r1 = await signed.fn.call({ quote_id: 'q-sold' }, { anonymous: true });
    expect(r1.json.locked).toBe(true);
    expect(signed.env.records('ContractValueLock')[0]).toMatchObject({ locked_trigger: 'signed', locked_by: 'customer-signature' });

    const sent = await setup('lockContractValue', { data: { Quote: [soldQuote({ status: 'Sent' })] } });
    const r2 = await sent.fn.call({ quote_id: 'q-sold' }, { anonymous: true });
    expect(r2.json).toEqual({ locked: false, reason: 'Quote is neither Sold nor signed' });
    expect(sent.env.writes()).toEqual([]);
  });

  it('is idempotent: a repeat event never replaces the snapshot, only re-asserts missing flags', async () => {
    const { env, fn } = await setup('lockContractValue', {
      data: {
        Quote: [soldQuote({ total: 99999 })],
        ContractValueLock: [{ id: 'lock-1', quote_id: 'q-sold', original: { total: 11300 }, locked_trigger: 'sold', locked_at: '2026-10-01T00:00:00.000Z', reconciliation_status: 'matched' }],
      },
    });
    const res = await fn.call({ quote_id: 'q-sold' }, { anonymous: true });
    expect(res.json).toMatchObject({ locked: true, already_locked: true, lock_id: 'lock-1', total: 11300 });
    expect(env.records('ContractValueLock')).toHaveLength(1);
    expect(env.records('Quote')[0]).toMatchObject({ contract_value_locked: true, contract_value_lock_id: 'lock-1', contract_value_locked_at: '2026-10-01T00:00:00.000Z' });

    // Flags already present: nothing at all is written.
    const again = await fn.call({ quote_id: 'q-sold' }, { anonymous: true });
    expect(again.json.already_locked).toBe(true);
    expect(env.writes().filter((w) => w.op !== 'create')).toHaveLength(1); // only the first re-assert
  });

  it('refuses a signed-in sales rep (403) and a missing quote id (400); a deleted quote is a no-op', async () => {
    const { env, fn } = await setup('lockContractValue', { user: staff.rep(), data: { Quote: [soldQuote()] } });
    expect((await fn.call({ quote_id: 'q-sold' })).status).toBe(403);
    expect((await fn.call({}, { user: staff.admin() })).status).toBe(400);
    env.addUser(staff.admin());
    expect((await fn.call({ quote_id: 'gone' }, { user: staff.admin() })).json).toEqual({ locked: false, reason: 'quote_not_found' });
    expect(env.records('ContractValueLock')).toEqual([]);
  });

  it('a mismatched recorded total is locked as-is but flagged for review', async () => {
    const { env, fn } = await setup('lockContractValue', {
      data: { Quote: [soldQuote({ total: 15000 })], ServiceLineItem: services },
    });
    const res = await fn.call({ quote_id: 'q-sold' }, { anonymous: true });
    expect(res.json).toMatchObject({ locked: true, total: 15000, reconciliation_status: 'mismatch_review' });
    expect(res.json.reconciliation_notes).toMatch(/does not match subtotal \+ tax/);
    expect(env.records('QuoteActivityLog')[0].description).toMatch(/Flagged for review/);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D32: an anonymous caller cannot lock a contract and name themselves in the audit trail', async () => {
    const { env, fn } = await setup('lockContractValue', { data: { Quote: [soldQuote()] } });
    const res = await fn.call({ quote_id: 'q-sold', actor_email: 'ceo@example.test', actor_name: 'The CEO' }, { anonymous: true });
    expect([401, 403]).toContain(res.status);
    expect(env.records('ContractValueLock')).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG M31: a consistent quote (subtotal + tax = total, lines = subtotal) locks with mismatch_amount 0', async () => {
    const { env, fn } = await setup('lockContractValue', { data: { Quote: [soldQuote()], ServiceLineItem: services } });
    await fn.call({ quote_id: 'q-sold' }, { anonymous: true });
    // Today the "recalculated" figure is pre-tax and compared with the tax-included total: mismatch = the $1,300 tax.
    expect(env.records('ContractValueLock')[0].mismatch_amount).toBe(0);
  });
});

describe('enforceContractValueLock', () => {
  const lock = { id: 'lock-1', quote_id: 'q-sold', original: { service_total: 10000, material_total: 0, management_fee: 0, condo_charge: 0, subtotal: 10000, tax_amount: 1300, total: 11300 } };

  it('restores the frozen value fields when something overwrote them, and logs it', async () => {
    const { env, fn } = await setup('enforceContractValueLock', {
      data: { Quote: [soldQuote({ total: 13000, subtotal: 11504.42, tax_amount: 1495.58 })], ContractValueLock: [lock] },
    });
    const res = await fn.call({ event: { entity_id: 'q-sold' } }, { anonymous: true });
    expect(res.json).toMatchObject({ enforced: true, restored: true, locked_total: 11300, changed_fields: ['subtotal', 'tax_amount', 'total'] });
    expect(env.records('Quote')[0]).toMatchObject({ total: 11300, subtotal: 10000, tax_amount: 1300 });
    expect(env.records('QuoteActivityLog')[0]).toMatchObject({ action: 'contract_value_lock_enforced', actor_email: 'system' });
  });

  it('keeps the change-order summary in step: sold add-ons add, sold credits subtract, cancelled ones are ignored', async () => {
    const { env, fn } = await setup('enforceContractValueLock', {
      user: staff.finance(),
      data: {
        Quote: [
          soldQuote(),
          { id: 'c1', parent_quote_id: 'q-sold', status: 'Sold', total: 2000, quote_number: 'TC-5001-A' },
          { id: 'c2', parent_quote_id: 'q-sold', status: 'Sold', total: -500 },
          { id: 'c3', parent_quote_id: 'q-sold', status: 'Cancelled', total: 9000 },
          { id: 'c4', parent_quote_id: 'q-sold', status: 'Pending', total: 700 },
        ],
        ContractValueLock: [lock],
      },
    });
    const res = await fn.call({ quote_id: 'q-sold' });
    expect(res.json).toMatchObject({ enforced: true, restored: false, revised_value: 12800 });
    expect(env.writes('Quote')).toEqual([]);
    expect(env.records('ContractValueLock')[0]).toMatchObject({
      approved_changes_amount: 2000,
      credits_amount: 500,
      revised_value: 12800,
      change_orders: expect.arrayContaining([expect.objectContaining({ quote_id: 'c1', amount: 2000 }), expect.objectContaining({ quote_id: 'c2', amount: -500 })]),
    });
    expect(env.records('ContractValueLock')[0].change_orders).toHaveLength(2);
  });

  it('a summary that is already current writes nothing', async () => {
    const { env, fn } = await setup('enforceContractValueLock', {
      data: { Quote: [soldQuote()], ContractValueLock: [{ ...lock, revised_value: 11300 }] },
    });
    const res = await fn.call({ quote_id: 'q-sold' }, { anonymous: true });
    expect(res.json.restored).toBe(false);
    expect(env.writes()).toEqual([]);
  });

  it('refuses a sales rep (403); unlocked or missing quotes are not enforced', async () => {
    const rep = await setup('enforceContractValueLock', { user: staff.rep(), data: { Quote: [soldQuote()], ContractValueLock: [lock] } });
    expect((await rep.fn.call({ quote_id: 'q-sold' })).status).toBe(403);
    expect(rep.env.writes()).toEqual([]);
    const none = await setup('enforceContractValueLock', { data: { Quote: [soldQuote()] } });
    expect((await none.fn.call({ quote_id: 'q-sold' }, { anonymous: true })).json).toEqual({ enforced: false, reason: 'not_locked' });
    expect((await none.fn.call({ quote_id: 'gone' }, { anonymous: true })).json).toEqual({ enforced: false, reason: 'quote_not_found' });
    expect((await none.fn.call({}, { anonymous: true })).status).toBe(400);
  });
});

describe('correctContractValue', () => {
  const lockRow = () => ({
    id: 'lock-1', quote_id: 'q-sold', quote_number: 'TC-5001', reconciliation_status: 'mismatch_review',
    original: { service_total: 10000, material_total: 0, management_fee: 0, condo_charge: 0, subtotal: 10000, tax_amount: 1300, total: 11300 },
    corrections: [],
  });
  const env0 = (user) => setup('correctContractValue', { user, data: { Quote: [soldQuote()], ContractValueLock: [lockRow()] } });

  it('finance corrects the locked value: new value frozen on quote, old value kept in history, audit logged', async () => {
    const { env, fn } = await env0(staff.finance());
    const res = await fn.call({ quote_id: 'q-sold', reason: 'Signed contract shows 12,430 incl. tax', values: { subtotal: 11000, tax_amount: 1430, total: 12430, bogus_field: 1 } });
    expect(res.status).toBe(200);
    const lock = env.records('ContractValueLock')[0];
    expect(lock.original).toMatchObject({ subtotal: 11000, tax_amount: 1430, total: 12430, service_total: 10000 });
    expect(lock.original).not.toHaveProperty('bogus_field');
    expect(lock.correction_count).toBe(1);
    expect(lock.corrections[0]).toMatchObject({
      by: 'finance@example.test', reason: 'Signed contract shows 12,430 incl. tax',
      old_values: expect.objectContaining({ total: 11300 }), new_values: expect.objectContaining({ total: 12430 }),
    });
    expect(lock.reconciliation_status).toBe('matched');
    expect(env.records('Quote')[0]).toMatchObject({ total: 12430, subtotal: 11000, tax_amount: 1430 });
    expect(env.records('QuoteActivityLog')[0].description).toBe('Locked contract value corrected from $11300 to $12430. Reason: Signed contract shows 12,430 incl. tax');
  });

  it('refuses reps and managers (403), short reasons and empty values (400), unlocked quotes (404)', async () => {
    for (const u of [staff.rep(), staff.salesManager()]) {
      const { env, fn } = await env0(u);
      expect((await fn.call({ quote_id: 'q-sold', reason: 'long enough reason', values: { total: 1 } })).status).toBe(403);
      expect(env.writes()).toEqual([]);
    }
    const { env, fn } = await env0(staff.admin());
    expect((await fn.call({ reason: 'long enough reason', values: { total: 1 } })).status).toBe(400);
    expect((await fn.call({ quote_id: 'q-sold', reason: 'too short', values: { total: 1 } })).status).toBe(400);
    expect((await fn.call({ quote_id: 'q-sold', reason: 'long enough reason', values: {} })).status).toBe(400);
    expect((await fn.call({ quote_id: 'other', reason: 'long enough reason', values: { total: 1 } })).status).toBe(404);
    expect(env.writes()).toEqual([]);
  });

  it('an anonymous caller changes nothing', async () => {
    const { env, fn } = await env0(null);
    const res = await fn.call({ quote_id: 'q-sold', reason: 'long enough reason', values: { total: 1 } }, { anonymous: true });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(env.writes()).toEqual([]);
  });
});

describe('reconcileContractValueLocks', () => {
  it('only admins may run it', async () => {
    const { env, fn } = await setup('reconcileContractValueLocks', { user: staff.finance(), data: { Quote: [soldQuote()] } });
    expect((await fn.call({})).status).toBe(403);
    expect((await fn.call({}, { anonymous: true })).status).toBeGreaterThanOrEqual(400);
    expect(env.writes()).toEqual([]);
  });

  it('single contract: locks a legacy sold quote with trigger "reconciled"; skips already-locked and unsold ones', async () => {
    const { env, fn } = await setup('reconcileContractValueLocks', {
      user: staff.admin(),
      data: {
        Quote: [soldQuote(), soldQuote({ id: 'q-draft', status: 'Draft' }), soldQuote({ id: 'q-locked' })],
        ServiceLineItem: services,
        ContractValueLock: [{ id: 'lock-x', quote_id: 'q-locked' }],
      },
    });
    const res = await fn.call({ quote_id: 'q-sold' });
    expect(res.json).toMatchObject({ locked: true, quote_number: 'TC-5001', total: 11300 });
    expect(env.records('ContractValueLock').find((l) => l.quote_id === 'q-sold')).toMatchObject({ locked_trigger: 'reconciled', locked_by: 'admin@example.test' });
    expect(env.records('Quote').find((q) => q.id === 'q-sold')).toMatchObject({ contract_value_locked: true, contract_value_lock_trigger: 'reconciled' });
    expect((await fn.call({ quote_id: 'q-locked' })).json).toEqual({ locked: false, reason: 'already_locked', lock_id: 'lock-x' });
    expect((await fn.call({ quote_id: 'q-draft' })).json.reason).toBe('Quote is neither Sold nor signed');
  });

  describe('CURRENT BEHAVIOUR — pending live check: batch mode with the pinned SDK', () => {
    // Batch mode calls Quote.filter(query, { sort, limit }). In @base44/sdk 0.8.63
    // (the installed version) that form returns a cursor PAGE ({ items, ... }), and
    // the code spreads it as an array -> "not iterable" -> 500. The function pins
    // sdk@0.8.54; whether that version already had the page form must be checked
    // live. Under the installed SDK's semantics batch reconciliation never runs.
    it('batch reconciliation fails with a 500 under the page-object filter semantics', async () => {
      const { env, fn } = await setup('reconcileContractValueLocks', {
        user: staff.admin(),
        data: { Quote: [soldQuote(), soldQuote({ id: 'q-2', status: 'Sent', signed_contract_url: 'https://fake-files.test/c.pdf' })] },
      });
      const res = await fn.call({ limit: 10 });
      expect(res.status).toBe(500);
      expect(res.json.error).toMatch(/iterable/);
      expect(env.records('ContractValueLock')).toEqual([]);
    });

    // Test-local shim: make filter(query, { sort, limit }) return a plain array,
    // i.e. the behaviour the code was written for (older SDK). Lets the batch
    // logic itself be checked.
    const arrayFilterClient = (env) => {
      const orig = env.clientFromRequest;
      env.clientFromRequest = (req) => {
        const c = orig(req);
        const wrapEntities = (ents) => new Proxy({}, {
          get(_t, name) {
            const h = ents[name];
            if (!h) return h;
            return { ...h, filter: (q, o, ...rest) => (o && typeof o === 'object' ? h.filter(q, o.sort, o.limit) : h.filter(q, o, ...rest)) };
          },
        });
        return new Proxy(c, {
          get(t, p) {
            if (p !== 'asServiceRole') return t[p];
            return new Proxy(t.asServiceRole, { get: (s, k) => (k === 'entities' ? wrapEntities(s.entities) : s[k]) });
          },
        });
      };
    };

    it('IF filter returned arrays: locks every unlocked sold/signed contract, flags mismatches, reports what remains', async () => {
      const { env, fn } = await setup('reconcileContractValueLocks', {
        user: staff.admin(),
        data: {
          Quote: [
            soldQuote(),
            soldQuote({ id: 'q-bad', quote_number: 'TC-BAD', total: 20000 }),
            soldQuote({ id: 'q-signed', status: 'Sent', signed_contract_url: 'https://fake-files.test/c.pdf' }),
            soldQuote({ id: 'q-done', contract_value_locked: true }),
            soldQuote({ id: 'q-draft', status: 'Draft' }),
            soldQuote({ id: 'q-del', is_deleted: true }),
          ],
          ServiceLineItem: services,
        },
      });
      arrayFilterClient(env);
      const res = await fn.call({ limit: 10 });
      expect(res.status).toBe(200);
      expect(res.json).toMatchObject({ processed: 3, locked: 3, remaining: 0 });
      expect(res.json.review).toEqual([expect.objectContaining({ quote_number: 'TC-BAD', total: 20000, status: 'mismatch_review' })]);
      expect(env.records('ContractValueLock').map((l) => l.quote_id).sort()).toEqual(['q-bad', 'q-signed', 'q-sold']);
      expect(env.records('Quote').filter((q) => q.contract_value_lock_trigger === 'reconciled').map((q) => q.id).sort()).toEqual(['q-bad', 'q-signed', 'q-sold']);
      expect(env.records('QuoteActivityLog')[0]).toMatchObject({ action: 'contract_value_reconciled', quote_number: 'RECONCILIATION', description: expect.stringContaining('1 flagged for review: TC-BAD') });

      const again = await fn.call({});
      expect(again.json).toMatchObject({ processed: 0, locked: 0, message: 'Every sold or signed contract already has a locked value.' });
    });
  });
});
