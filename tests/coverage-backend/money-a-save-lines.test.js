// saveQuoteLineItems: the server side of every Quote Builder line-item save.
//
// Functions covered: saveQuoteLineItems (with base44/shared/contractLock.ts
//   pricedScopeChanged).
// Finding IDs: D27 (stale editor copy overwrites purchasing fields), D23/D29
//   context (managed-lines list), sold-quote and contract-lock guards.
//
// Plain English: a save must only touch the quote the caller may edit, must be
// refused on Sold jobs (except admin/finance) and on locked contracts when a
// price, quantity or SKU changes, must update existing rows in place instead of
// deleting and re-creating them, must never delete rows the editor did not load
// or the AFS archive rows, and must refuse a save that would duplicate lines.
// Synthetic data only.
import { describe, expect, it } from 'vitest';
import { createMemoryStore } from '../harness/index.js';
import { setup, staff, useHarness } from './_helpers.js';

useHarness();

const quote = (o = {}) => ({ id: 'q1', quote_number: 'TC-6001', status: 'Draft', sales_rep_email: 'rep@example.test', total: 1130, ...o });
const svc = (o = {}) => ({ id: 's1', quote_id: 'q1', line_item_name: 'Demolition', service_type: 'Labour', unit_price: 500, quantity: 1, total_price: 500, ...o });
const mat = (o = {}) => ({ id: 'm1', quote_id: 'q1', material: 'Test Tile', sku: 'SKU-1', unit_price: 10, quantity: 2, material_allowance: 0, ...o });

const env1 = (user, data = {}) => setup('saveQuoteLineItems', {
  user,
  data: { Quote: [quote()], ServiceLineItem: [svc()], MaterialLineItem: [mat()], ...data },
});
const strip = ({ created_date, updated_date, created_by, created_by_id, ...r }) => r;

describe('saveQuoteLineItems — who may save', () => {
  it('the assigned rep saves; another rep is refused with 403 and nothing is written', async () => {
    const { env, fn } = await env1(staff.rep());
    expect((await fn.call({ quoteId: 'q1', services: [svc({ description: 'new words' })], materials: [mat()] })).status).toBe(200);
    env.addUser(staff.rep2());
    const before = env.writes().length;
    const res = await fn.call({ quoteId: 'q1', services: [], materials: [] }, { user: staff.rep2() });
    expect(res.status).toBe(403);
    expect(env.writes().length).toBe(before);
    expect(env.records('ServiceLineItem')).toHaveLength(1);
  });

  it('the quote creator is authorised even when the rep email on the quote is different', async () => {
    const { env, fn } = await env1(staff.rep2(), { Quote: [quote({ sales_rep_email: 'old-directory@example.test', created_by_id: 'u-rep2' })] });
    const res = await fn.call({ quoteId: 'q1', services: [svc()], materials: [mat()] });
    expect(res.status).toBe(200);
    expect(env.records('QuoteActivityLog')[0]).toMatchObject({ action: 'line_items_saved', actor_email: 'rep2@example.test' });
  });

  it('rejects a missing/"new" quote id (400) and an unknown quote (404); anonymous callers write nothing', async () => {
    const { env, fn } = await env1(staff.admin());
    expect((await fn.call({ quoteId: 'new' })).status).toBe(400);
    expect((await fn.call({})).status).toBe(400);
    expect((await fn.call({ quoteId: 'nope', services: [] })).status).toBe(404);
    expect((await fn.call({ quoteId: 'q1', services: [] }, { anonymous: true })).status).toBeGreaterThanOrEqual(400);
    expect(env.writes()).toEqual([]);
  });
});

describe('saveQuoteLineItems — sold and locked contracts', () => {
  it('a Sold quote is refused for a rep and a sales manager, with the sold flag', async () => {
    for (const u of [staff.rep(), staff.salesManager()]) {
      const { env, fn } = await env1(u, { Quote: [quote({ status: 'Sold' })] });
      const res = await fn.call({ quoteId: 'q1', services: [], materials: [] });
      expect(res.status).toBe(403);
      expect(res.json).toMatchObject({ sold: true, error: expect.stringContaining('marked Sold') });
      expect(env.writes()).toEqual([]);
    }
  });

  it('finance may override a Sold quote, and the save is logged as a sold-quote edit', async () => {
    const { env, fn } = await env1(staff.finance(), { Quote: [quote({ status: 'Sold Paid in Full' })] });
    const res = await fn.call({ quoteId: 'q1', services: [svc({ unit_price: 600, total_price: 600 })], materials: [mat()] });
    expect(res.status).toBe(200);
    expect(env.records('ServiceLineItem')[0].unit_price).toBe(600);
    expect(env.records('QuoteActivityLog')[0]).toMatchObject({ action: 'sold_quote_edited', description: expect.stringMatching(/^Sold-quote override edit by Test Finance/) });
  });

  const locked = (lockScope) => ({
    Quote: [quote({ status: 'Sold', contract_value_locked: true })],
    ContractValueLock: [{ quote_id: 'q1', original: { total: 1130 }, scope: lockScope }],
  });
  const lockScope = {
    service_lines: [{ name: 'Demolition', service_type: 'Labour', unit_price: 500, quantity: 1 }],
    material_lines: [{ material: 'Test Tile', sku: 'SKU-1', unit_price: 10, quantity: 2, material_allowance: 0 }],
  };

  it('a locked contract refuses a price change even from an admin, and logs the blocked attempt', async () => {
    const { env, fn } = await env1(staff.admin(), locked(lockScope));
    const res = await fn.call({ quoteId: 'q1', services: [svc({ unit_price: 450, total_price: 450 })], materials: [mat()] });
    expect(res.status).toBe(403);
    expect(res.json.contract_locked).toBe(true);
    expect(env.records('ServiceLineItem')[0].unit_price).toBe(500);
    expect(env.records('QuoteActivityLog')).toEqual([expect.objectContaining({ action: 'contract_value_lock_blocked', description: expect.stringContaining('locked total $1130') })]);
  });

  it('a locked contract refuses a SKU change and an added line', async () => {
    for (const payload of [
      { services: [svc()], materials: [mat({ sku: 'SKU-2' })] },
      { services: [svc(), svc({ id: undefined, _key: 'k2', line_item_name: 'Extra', unit_price: 1 })], materials: [mat()] },
    ]) {
      const { env, fn } = await env1(staff.admin(), locked(lockScope));
      expect((await fn.call({ quoteId: 'q1', ...payload })).status).toBe(403);
      expect(env.writes().filter((w) => w.entity !== 'QuoteActivityLog')).toEqual([]);
    }
  });

  it('a locked contract still saves wording-only edits', async () => {
    const { env, fn } = await env1(staff.admin(), locked(lockScope));
    const res = await fn.call({ quoteId: 'q1', services: [svc({ description: 'Remove existing tub and surround' })], materials: [mat({ description: 'Grey porcelain' })] });
    expect(res.status).toBe(200);
    expect(env.records('ServiceLineItem')[0].description).toBe('Remove existing tub and surround');
    expect(env.records('MaterialLineItem')[0].description).toBe('Grey porcelain');
  });

  it('a lock without a scope snapshot compares against the stored lines', async () => {
    const { env, fn } = await env1(staff.admin(), locked(undefined));
    expect((await fn.call({ quoteId: 'q1', services: [svc({ quantity: 2 })], materials: [mat()] })).status).toBe(403);
    expect((await fn.call({ quoteId: 'q1', services: [svc({ description: 'x' })], materials: [mat()] })).status).toBe(200);
    expect(env.records('ServiceLineItem')).toHaveLength(1);
  });
});

describe('saveQuoteLineItems — writes', () => {
  it('updates listed rows in place (same id), creates new rows, deletes dropped rows, and summarises the change', async () => {
    const { env, fn } = await env1(staff.rep(), { ServiceLineItem: [svc(), svc({ id: 's2', line_item_name: 'Old Line' })] });
    const res = await fn.call({
      quoteId: 'q1',
      services: [svc({ unit_price: 550, total_price: 550 }), { _key: 'k-new', line_item_name: 'Plumbing rough-in', unit_price: 900, quantity: 1, total_price: 900 }],
      materials: [],
    });
    expect(res.status).toBe(200);
    const rows = env.records('ServiceLineItem');
    expect(rows.map((r) => r.line_item_name).sort()).toEqual(['Demolition', 'Plumbing rough-in']);
    expect(rows.find((r) => r.id === 's1').unit_price).toBe(550);
    const created = rows.find((r) => r.line_item_name === 'Plumbing rough-in');
    expect(created).toMatchObject({ quote_id: 'q1', client_row_id: 'k-new', is_optional: false });
    expect(env.records('MaterialLineItem')).toEqual([]);
    expect(res.json.savedServices.map((s) => s.id).sort()).toEqual(rows.map((r) => r.id).sort());
    expect(env.records('QuoteActivityLog')[0]).toMatchObject({ action: 'line_items_saved', actor_email: 'rep@example.test' });
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-SQ2: the audit summary counts a row updated in place twice (reports "+2" for one new line)', async () => {
    // saveQuoteLineItems:137 keptServices includes rows the payload claimed, and :273-276 adds both lists.
    const { env, fn } = await env1(staff.rep(), { ServiceLineItem: [svc(), svc({ id: 's2', line_item_name: 'Old Line' })] });
    await fn.call({
      quoteId: 'q1',
      services: [svc(), { _key: 'k-new', line_item_name: 'Plumbing rough-in', unit_price: 900, quantity: 1, total_price: 900 }],
      materials: [mat()],
    });
    expect(env.records('QuoteActivityLog')[0].description).toBe('Line items saved by Test Rep — +1 service line, -1 service line.');
  });

  it('a row re-sent without its id is matched by client_row_id and updated, not duplicated', async () => {
    const { env, fn } = await env1(staff.rep(), { ServiceLineItem: [svc({ client_row_id: 'k-1' })] });
    const res = await fn.call({ quoteId: 'q1', services: [{ client_row_id: 'k-1', line_item_name: 'Demolition', unit_price: 520, quantity: 1, total_price: 520 }], materials: [mat()] });
    expect(res.status).toBe(200);
    expect(env.records('ServiceLineItem')).toEqual([expect.objectContaining({ id: 's1', unit_price: 520 })]);
    expect(env.writes('ServiceLineItem').map((w) => w.op)).toEqual(['update']);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-SQ1: a stored row re-sent with only its row key (_key, no id) is updated, not deleted then lost', async () => {
    // The delete pass (saveQuoteLineItems:116-136) claims rows by id / client_row_id only, but the write
    // pass (:236-239) also derives client_row_id from _key. The stored row is deleted, the update then
    // 404s, the save returns 500 and the line is gone.
    const { env, fn } = await env1(staff.rep(), { ServiceLineItem: [svc({ client_row_id: 'k-1' })] });
    const res = await fn.call({ quoteId: 'q1', services: [{ _key: 'k-1', line_item_name: 'Demolition', unit_price: 520, quantity: 1, total_price: 520 }], materials: [mat()] });
    expect(res.status).toBe(200);
    expect(env.records('ServiceLineItem')).toEqual([expect.objectContaining({ id: 's1', unit_price: 520 })]);
  });

  it('rows the editor did not load (manageLineIds) and AFS Archive rows are never deleted', async () => {
    const { env, fn } = await env1(staff.rep(), {
      ServiceLineItem: [svc(), svc({ id: 's-late', line_item_name: 'Merged in later' })],
      MaterialLineItem: [mat(), mat({ id: 'm-arch', material: 'Archived', source: 'AFS Archive' }), mat({ id: 'm-late', material: 'Advisor line' })],
    });
    const res = await fn.call({
      quoteId: 'q1', services: [svc()], materials: [mat()],
      manageLineIds: { services: ['s1'], materials: ['m1'] },
    });
    expect(res.status).toBe(200);
    expect(env.records('ServiceLineItem').map((r) => r.id).sort()).toEqual(['s-late', 's1']);
    expect(env.records('MaterialLineItem').map((r) => r.id).sort()).toEqual(['m-arch', 'm-late', 'm1']);
    expect(env.writes().filter((w) => w.op === 'delete')).toEqual([]);
  });

  it('without manageLineIds, an emptied list deletes the stored rows, but AFS Archive rows survive', async () => {
    const { env, fn } = await env1(staff.rep(), { MaterialLineItem: [mat(), mat({ id: 'm-arch', material: 'Archived', source: 'AFS Archive' })] });
    await fn.call({ quoteId: 'q1', services: [], materials: [] });
    expect(env.records('ServiceLineItem')).toEqual([]);
    expect(env.records('MaterialLineItem').map((r) => r.id)).toEqual(['m-arch']);
  });

  it('the same row submitted twice (same id or same row key) is saved once', async () => {
    const { env, fn } = await env1(staff.rep(), { ServiceLineItem: [] , MaterialLineItem: [] });
    const row = { _key: 'k-a', line_item_name: 'Vanity install', unit_price: 300, quantity: 1, total_price: 300 };
    const res = await fn.call({ quoteId: 'q1', services: [row, { ...row }], materials: [] });
    expect(res.status).toBe(200);
    expect(env.records('ServiceLineItem')).toHaveLength(1);
  });

  it('refuses (409) a save that would create copies of an existing line; nothing is written', async () => {
    const { env, fn } = await env1(staff.rep());
    const res = await fn.call({
      quoteId: 'q1',
      services: [svc(), { _key: 'copy-1', line_item_name: 'Demolition', unit_price: 500, quantity: 1 }],
      materials: [mat(), { _key: 'copy-m', material: 'Test Tile', sku: 'SKU-1', unit_price: 10, quantity: 2 }],
    });
    expect(res.status).toBe(409);
    expect(res.json).toMatchObject({ duplicated_lines: true, error: expect.stringContaining('2 duplicate lines (Demolition, Test Tile)') });
    expect(env.writes().map((w) => w.entity)).toEqual(['QuoteActivityLog']);
    expect(env.records('QuoteActivityLog')[0].action).toBe('line_items_duplicate_blocked');
  });

  it('two identical NEW lines are refused, but the same service in two different sections is real scope', async () => {
    const a = { line_item_name: 'Demo', unit_price: 100, quantity: 1 };
    const dup = await env1(staff.rep(), { ServiceLineItem: [], MaterialLineItem: [] });
    expect((await dup.fn.call({ quoteId: 'q1', services: [{ ...a, _key: 1 }, { ...a, _key: 2 }], materials: [] })).status).toBe(409);
    expect(dup.env.records('ServiceLineItem')).toEqual([]);

    const sections = await env1(staff.rep(), { ServiceLineItem: [], MaterialLineItem: [] });
    const res = await sections.fn.call({ quoteId: 'q1', services: [{ ...a, _key: 1, section_id: 'main' }, { ...a, _key: 2, section_id: 'ensuite' }], materials: [] });
    expect(res.status).toBe(200);
    expect(sections.env.records('ServiceLineItem').map((r) => r.section_id).sort()).toEqual(['ensuite', 'main']);
  });

  it('a rate-limited database surfaces as 429 with rate_limited, not a bare 500', async () => {
    const store = createMemoryStore({});
    const find = store.find.bind(store);
    store.find = async (entity, q) => {
      if (entity === 'ServiceLineItem') {
        const err = new Error('App entity ServiceLineItem traffic volume limit exceeded (429)');
        err.response = { data: { detail: 'Retry after 0 seconds' } };
        throw err;
      }
      return find(entity, q);
    };
    const { fn } = await setup('saveQuoteLineItems', { store, user: staff.admin(), data: { Quote: [quote()] } });
    const res = await fn.call({ quoteId: 'q1', services: [], materials: [] });
    expect(res.status).toBe(429);
    expect(res.json.rate_limited).toBe(true);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D27: a save from a stale editor copy does not wipe purchasing fields set by Purchasing since', async () => {
    // Purchasing sent the PO after the rep opened the quote; the rep's copy still has the old (empty) values.
    const { env, fn } = await env1(staff.rep(), { MaterialLineItem: [mat({ po_sent_date: '2026-11-01', po_sent_to: 'vendor@example.test' })] });
    const stale = strip(mat({ po_sent_date: null, po_sent_to: null, description: 'rep edit' }));
    await fn.call({ quoteId: 'q1', services: [svc()], materials: [stale] });
    expect(env.records('MaterialLineItem')[0]).toMatchObject({ description: 'rep edit', po_sent_date: '2026-11-01', po_sent_to: 'vendor@example.test' });
  });
});
