// Lab fix trial (branch lab-fix-trial): function-level tests for the fixes
// C03, L20, M05, L19, L27 and L17/L18, run through the fake Base44 harness.
// The helper-level tests for the same fixes are in tests/labFixTrial.test.js.
//
// Each test name starts with its finding id. Every test here was checked to go red
// with its fix undone (see the commit message of the commit that added this file).
//
// Synthetic data only: PAT EXAMPLE style names, @example.test addresses.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createFakeBase44, createMemoryStore, loadFunction, REPO_ROOT } from '../harness/index.js';
import { setup, staff, useHarness } from './_helpers.js';
import { importMetaLead } from '../../base44/shared/importMetaLead.js';

useHarness();

// ------------------------------------------------------------------ helpers

/**
 * A memory store with two test hooks:
 *  - lockOrder: 'asc' lists ContractValueLock rows oldest first, whatever sort the
 *    caller asked for (a database is free to list them in any order).
 *  - beforeFirstInsert[entity](row, store): runs once, just before the first record of
 *    that entity is inserted by the function, to play "another run" writing in between.
 */
function hookedStore({ lockOrder, beforeFirstInsert = {} } = {}) {
  const base = createMemoryStore();
  const fired = new Set();
  let seeding = true;
  return {
    ...base,
    kind: 'hooked',
    endSeeding() { seeding = false; },
    async find(entity, args = {}) {
      if (entity === 'ContractValueLock' && lockOrder === 'asc') return base.find(entity, { ...args, sort: 'created_date' });
      return base.find(entity, args);
    },
    async insert(entity, row) {
      if (!seeding && beforeFirstInsert[entity] && !fired.has(entity)) {
        fired.add(entity);
        await beforeFirstInsert[entity](row, base);
      }
      return base.insert(entity, row);
    },
    dump: base.dump,
    entityNames: base.entityNames,
  };
}

async function setupHooked(name, opts, storeOpts) {
  const store = hookedStore(storeOpts);
  const env = createFakeBase44({ ...opts, store });
  await env.ready;
  store.endSeeding();
  const fn = await loadFunction(name, env);
  return { env, fn };
}

// Same shim as money-a-payments-lock.test.js: make filter(query, { sort, limit }) return a
// plain array (the form reconcileContractValueLocks batch mode was written for).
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

const soldQuote = (o = {}) => ({
  id: 'q-sold', quote_number: 'TC-7001', customer_name: 'PAT EXAMPLE', status: 'Sold',
  service_total: 10000, material_total: 0, management_fee: 0, condo_charge: 0,
  subtotal: 10000, tax_rate: 13, tax_amount: 1300, total: 11300, ...o,
});
const services = [{ quote_id: 'q-sold', line_item_name: 'Demolition', service_type: 'Labour', unit_price: 10000, quantity: 1, total_price: 10000 }];

// Minutes before a fixed instant, newest first (index 0 = newest).
const BASE_MS = Date.UTC(2026, 10, 30, 12, 0, 0);
const minutesAgo = (n) => new Date(BASE_MS - n * 60_000).toISOString();

// ------------------------------------------------------------------ C03
describe('C03: one contract value lock per quote', () => {
  it('C03 lockContractValue run twice at once on one Sold quote leaves exactly one lock, and the quote points to it', async () => {
    const { env, fn } = await setup('lockContractValue', { data: { Quote: [soldQuote()], ServiceLineItem: services } });
    const [a, b] = await Promise.all([
      fn.call({ quote_id: 'q-sold' }, { anonymous: true }),
      fn.call({ quote_id: 'q-sold' }, { anonymous: true }),
    ]);
    // The harness interleaves the two runs at every await, so both read "no lock yet"
    // and both created one: the race really happened.
    expect(env.writes('ContractValueLock').filter((w) => w.op === 'create')).toHaveLength(2);

    const locks = env.records('ContractValueLock');
    expect(locks).toHaveLength(1);
    expect(env.records('Quote')[0]).toMatchObject({ contract_value_locked: true, contract_value_lock_id: locks[0].id });
    const [winner, loser] = a.json.already_locked ? [b, a] : [a, b];
    expect(winner.json).toMatchObject({ locked: true, lock_id: locks[0].id });
    expect(loser.json).toMatchObject({ locked: true, already_locked: true, lock_id: locks[0].id });
  });

  it('C03 lockContractValue: a lock written by another run between our read and our create wins; ours is removed', async () => {
    // Deterministic race: just before this run's ContractValueLock insert, "another run"
    // inserts its own (created 1 ms earlier).
    const { env, fn } = await setupHooked('lockContractValue', { data: { Quote: [soldQuote()], ServiceLineItem: services } }, {
      beforeFirstInsert: {
        ContractValueLock: (row, store) => store.insert('ContractValueLock', {
          id: 'lock-other-run', quote_id: row.quote_id, original: { total: 11300 }, reconciliation_status: 'matched',
          created_date: new Date(Date.parse(row.created_date) - 1).toISOString(),
        }),
      },
    });
    const res = await fn.call({ quote_id: 'q-sold' }, { anonymous: true });
    expect(env.records('ContractValueLock').map((l) => l.id)).toEqual(['lock-other-run']);
    expect(res.json).toMatchObject({ locked: true, already_locked: true, lock_id: 'lock-other-run' });
    // This run must not point the quote at its own (deleted) lock; the other run writes the flags.
    expect(env.records('Quote')[0].contract_value_lock_id).toBeUndefined();
  });

  it('C03 reconcileContractValueLocks batch: a quote with a lock record but no "locked" flag gets no second lock; its flags point at the existing lock', async () => {
    const { env, fn } = await setup('reconcileContractValueLocks', {
      user: staff.admin(),
      data: {
        Quote: [soldQuote()],
        ServiceLineItem: services,
        ContractValueLock: [{ id: 'lock-existing', quote_id: 'q-sold', locked_trigger: 'sold', locked_at: '2026-10-01T00:00:00.000Z', original: { total: 11300 } }],
      },
    });
    arrayFilterClient(env);
    const res = await fn.call({ limit: 10 });
    expect(res.status).toBe(200);
    expect(env.records('ContractValueLock').map((l) => l.id)).toEqual(['lock-existing']);
    expect(env.records('Quote')[0]).toMatchObject({
      contract_value_locked: true, contract_value_lock_id: 'lock-existing',
      contract_value_lock_trigger: 'sold', contract_value_locked_at: '2026-10-01T00:00:00.000Z',
    });
    expect(res.json).toMatchObject({ processed: 1, locked: 0, repointed: 1 });
  });

  it('C03 reconcileContractValueLocks batch: a lock made by another run during the batch wins; no second lock, quote not pointed at ours', async () => {
    const { env, fn } = await setupHooked('reconcileContractValueLocks', {
      user: staff.admin(),
      data: { Quote: [soldQuote()], ServiceLineItem: services },
    }, {
      beforeFirstInsert: {
        ContractValueLock: (row, store) => store.insert('ContractValueLock', {
          id: 'lock-other-run', quote_id: row.quote_id, created_date: new Date(Date.parse(row.created_date) - 1).toISOString(),
        }),
      },
    });
    arrayFilterClient(env);
    const res = await fn.call({ limit: 10 });
    expect(res.status).toBe(200);
    expect(env.records('ContractValueLock').map((l) => l.id)).toEqual(['lock-other-run']);
    expect(env.records('Quote')[0].contract_value_lock_id).toBeUndefined();
    expect(res.json.locked).toBe(0);
  });

  it('C03 reconcileContractValueLocks single quote: a lock made by another run in between wins and is reported', async () => {
    const { env, fn } = await setupHooked('reconcileContractValueLocks', {
      user: staff.admin(),
      data: { Quote: [soldQuote()], ServiceLineItem: services },
    }, {
      beforeFirstInsert: {
        ContractValueLock: (row, store) => store.insert('ContractValueLock', {
          id: 'lock-other-run', quote_id: row.quote_id, created_date: new Date(Date.parse(row.created_date) - 1).toISOString(),
        }),
      },
    });
    const res = await fn.call({ quote_id: 'q-sold' });
    expect(env.records('ContractValueLock').map((l) => l.id)).toEqual(['lock-other-run']);
    expect(res.json).toEqual({ locked: false, reason: 'already_locked', lock_id: 'lock-other-run' });
  });
});

// ------------------------------------------------------------------ L20
describe('L20: the lock that counts is the one Quote.contract_value_lock_id points to', () => {
  // Two locks; the quote points at the NEWER one; the store lists the OLDER one first.
  // (Pointer at the newer lock so "oldest" and "first listed" both give the wrong answer.)
  const original = (total) => ({ service_total: total / 1.13, material_total: 0, management_fee: 0, condo_charge: 0, subtotal: total / 1.13, tax_amount: total - total / 1.13, total });
  const pointedOriginal = { service_total: 10000, material_total: 0, management_fee: 0, condo_charge: 0, subtotal: 10000, tax_amount: 1300, total: 11300 };
  const locks = () => [
    {
      id: 'lock-stray', quote_id: 'q-sold', created_date: '2026-10-01T00:00:00.000Z', original: original(9040),
      reconciliation_status: 'mismatch_review', corrections: [],
      scope: { service_lines: [{ name: 'Demolition', service_type: 'Labour', quantity: 1, unit_price: 8000, total_price: 8000, is_optional: false }], material_lines: [] },
    },
    {
      id: 'lock-pointed', quote_id: 'q-sold', created_date: '2026-11-01T00:00:00.000Z', original: pointedOriginal,
      reconciliation_status: 'matched', corrections: [],
      scope: { service_lines: [{ name: 'Demolition', service_type: 'Labour', quantity: 1, unit_price: 10000, total_price: 10000, is_optional: false }], material_lines: [] },
    },
  ];
  const lockedQuote = () => soldQuote({
    contract_value_locked: true, contract_value_lock_id: 'lock-pointed',
    contract_value_lock_trigger: 'sold', contract_value_locked_at: '2026-11-01T00:00:00.000Z',
  });
  const run = (name, user) => setupHooked(name, { user, data: { Quote: [lockedQuote()], ContractValueLock: locks(), ServiceLineItem: services } }, { lockOrder: 'asc' });

  it('L20 (precondition) the store lists the stray lock first', async () => {
    const { env } = await run('lockContractValue', staff.finance());
    const listed = await env.client.asServiceRole.entities.ContractValueLock.filter({ quote_id: 'q-sold' });
    expect(listed.map((l) => l.id)).toEqual(['lock-stray', 'lock-pointed']);
  });

  it('L20 correctContractValue corrects the pointed lock and leaves the other untouched', async () => {
    const { env, fn } = await run('correctContractValue', staff.finance());
    const res = await fn.call({ quote_id: 'q-sold', reason: 'Signed contract shows 12,430 incl. tax', values: { subtotal: 11000, tax_amount: 1430, total: 12430 } });
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(env.records('ContractValueLock').map((l) => [l.id, l]));
    expect(byId['lock-pointed'].original.total).toBe(12430);
    expect(byId['lock-pointed'].corrections).toHaveLength(1);
    expect(byId['lock-pointed'].corrections[0].old_values.total).toBe(11300);
    expect(byId['lock-stray'].original.total).toBe(9040);
    expect(byId['lock-stray'].corrections).toEqual([]);
  });

  it('L20 enforceContractValueLock measures the quote against the pointed lock (quote matches it: nothing restored)', async () => {
    const { env, fn } = await run('enforceContractValueLock', null);
    const res = await fn.call({ quote_id: 'q-sold' }, { anonymous: true });
    expect(res.json).toMatchObject({ enforced: true, restored: false });
    expect(env.records('Quote')[0]).toMatchObject({ total: 11300, subtotal: 10000, tax_amount: 1300 });
    expect(env.writes('Quote')).toEqual([]);
  });

  it('L20 saveQuoteLineItems compares a save against the pointed lock scope (unchanged scope is not blocked)', async () => {
    const { env, fn } = await run('saveQuoteLineItems', staff.admin());
    const res = await fn.call({
      quoteId: 'q-sold',
      services: [{ line_item_name: 'Demolition', service_type: 'Labour', unit_price: 10000, quantity: 1, total_price: 10000, description: 'reworded only' }],
      materials: [],
    });
    expect(res.json?.contract_locked).toBeUndefined();
    expect(res.status).toBe(200);
    expect(env.records('QuoteActivityLog').filter((l) => l.action === 'contract_value_lock_blocked')).toEqual([]);
  });

  it('L20 saveQuoteLineItems blocks a price change measured against the pointed lock', async () => {
    const { fn } = await run('saveQuoteLineItems', staff.admin());
    // 8000 equals the stray lock's scope but not the pointed one: must be blocked.
    const res = await fn.call({
      quoteId: 'q-sold',
      services: [{ line_item_name: 'Demolition', service_type: 'Labour', unit_price: 8000, quantity: 1, total_price: 8000 }],
      materials: [],
    });
    expect(res.status).toBe(403);
    expect(res.json.contract_locked).toBe(true);
  });

  it('L20 lockContractValue on an already-locked quote returns the pointed lock id', async () => {
    const { env, fn } = await run('lockContractValue', null);
    const res = await fn.call({ quote_id: 'q-sold' }, { anonymous: true });
    expect(res.json).toMatchObject({ locked: true, already_locked: true, lock_id: 'lock-pointed', total: 11300 });
    expect(env.records('ContractValueLock')).toHaveLength(2);
  });
});

// ------------------------------------------------------------------ M05
describe('M05: material order total follows its lines', () => {
  it('M05 generateRoughMaterialDelta leaves MaterialOrder.total_amount = sum of all its lines (above $5,000)', async () => {
    const { env, fn } = await setup('generateRoughMaterialDelta', {
      data: {
        Quote: [{
          id: 'q1', quote_number: 'TC-7101', customer_name: 'PAT EXAMPLE', renovation_type: '3PC Bathroom', status: 'Sold',
          project_manager_email: 'pm@example.test', project_manager_name: 'Test PM',
          scope_change_for_scheduling_at: minutesAgo(60 * 24), scope_change_for_scheduling_note: 'Added a niche',
        }],
        RoughMaterialList: [{ id: 'rl-base', quote_id: 'q1', is_delta: false, status: 'approved', created_date: minutesAgo(60 * 24 * 10) }],
        RoughMaterialItem: [{ id: 'ri-1', list_id: 'rl-base', description: 'Sand mix', sku: '1000111', store_qty: 2, shop_qty: 0, unit_price: 9 }],
        MaterialOrder: [{ id: 'mo1', quote_id: 'q1', total_amount: 3000 }],
        // A line already on the order (from the original rough list)
        MaterialLineItem: [{ id: 'ml-orig', quote_id: 'q1', material_order_id: 'mo1', material: 'Original rough', quantity: 1, unit_price: 3000, total_allowance: 3000 }],
        MaterialPriceCache: [{ sku: 'BOARD-1', unit_price: 1300.25, fetched_at: new Date().toISOString(), product_name: 'Cement board' }],
      },
      integrations: {
        InvokeLLM: {
          delta_summary: '+2 cement board pallets, +2 mesh tape',
          materials: [
            { description: 'Cement board pallet', sku: 'BOARD-1', store_qty: 2, shop_qty: 0, unit: 'pallet' },
            { description: 'Mesh tape', sku: '', store_qty: 2, shop_qty: 0, unit_price: 4, unit: 'roll' },
          ],
        },
      },
    });
    const res = await fn.call({ quote_id: 'q1' }, { anonymous: true });
    expect(res.json).toMatchObject({ success: true, order_linked: true, materials_added: 2 });
    const lines = env.records('MaterialLineItem').filter((l) => l.material_order_id === 'mo1');
    expect(lines).toHaveLength(3);
    const sum = Math.round(lines.reduce((s, l) => s + Number(l.total_allowance || 0), 0) * 100) / 100;
    expect(sum).toBe(5608.5);
    expect(env.records('MaterialOrder')[0].total_amount).toBe(sum);
  });
});

// ------------------------------------------------------------------ L19
describe('L19: every lead gets the next number, read from all leads', () => {
  const metaReq = (body) => new Request('https://fake-base44.test/functions/import-meta-lead', {
    method: 'POST', headers: { 'x-integration-key': 'test-key', 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });

  it('L19 importMetaLead numbers the lead above the highest existing number (2000 -> 2001) without calling functions.invoke', async () => {
    const env = createFakeBase44({ data: { Lead: [{ id: 'lead-old', customer_name: 'OLD EXAMPLE', lead_number: '2000' }] } });
    // If the import still went through generateLeadNumber, this stand-in would answer 1001.
    env.onInvoke('generateLeadNumber', () => ({ lead_number: '1001' }));
    const res = await importMetaLead(metaReq({ meta_lead_id: '4440001', full_name: 'PAT EXAMPLE', email: 'pat@example.test' }), {
      key: 'test-key', client: () => env.client, assign: async () => ({}),
    });
    expect(res.status).toBe(201);
    const created = env.records('Lead').find((l) => l.booking_id === 'META:4440001');
    expect(created.lead_number).toBe('2001');
    expect(env.functionCalls()).toEqual([]);
  });

  // 10,500 leads, newest first; the highest number sits on the OLDEST lead (beyond the newest 10,000).
  const manyLeads = ({ unnumberedNewest = false } = {}) => Array.from({ length: 10_500 }, (_, i) => ({
    id: `lead-${String(i).padStart(5, '0')}`,
    customer_name: 'PAT EXAMPLE',
    created_date: minutesAgo(i + 1),
    lead_number: i === 10_499 ? '50000' : (unnumberedNewest && i === 0 ? '' : String(1001 + (i % 9000))),
  }));

  it('L19 generateLeadNumber with more than 10,000 leads counts the highest number even when it is on an old lead', async () => {
    const { fn } = await setup('generateLeadNumber', { user: staff.rep(), data: { Lead: manyLeads() } });
    const res = await fn.call({});
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ lead_number: '50001' });
  }, 60_000);

  it('L19 backfillLeadNumbers numbers an unnumbered lead from above the max of ALL leads', async () => {
    const { env, fn } = await setup('backfillLeadNumbers', { user: staff.admin(), data: { Lead: manyLeads({ unnumberedNewest: true }) } });
    const res = await fn.call({});
    expect(res.json).toMatchObject({ success: true, updated_count: 1, next_lead_number: '50002' });
    expect(env.records('Lead').find((l) => l.id === 'lead-00000').lead_number).toBe('50001');
  }, 60_000);

  it('L19 fetchNextLeadNumber (screens) returns the server number as text, and null when it cannot be fetched', async () => {
    // Imported here so the rest of this file still runs where the helper does not exist (before the fix).
    const { fetchNextLeadNumber } = await import('../../src/lib/leadNumberClient.js');
    const calls = [];
    const ok = { functions: { invoke: async (name, payload) => { calls.push([name, payload]); return { data: { lead_number: 2001 } }; } } };
    expect(await fetchNextLeadNumber(ok)).toBe('2001');
    expect(calls).toEqual([['generateLeadNumber', undefined]]);
    expect(await fetchNextLeadNumber({ functions: { invoke: async () => ({ data: {} }) } })).toBe(null);
    expect(await fetchNextLeadNumber({ functions: { invoke: async () => { throw new Error('401'); } } })).toBe(null);
  });

  // Static check of the screens: every `entities.Lead.create(` in src/ must sit in a function
  // that sets lead_number or calls fetchNextLeadNumber before it.
  // Allowed exceptions (each checked separately below):
  //  - src/pages/Leads.jsx: createMutation's mutationFn gets the payload from handleSubmit,
  //    which puts the generated lead_number into createMutation.mutate({...}).
  //  - src/lib/leadBulkImport.js: the per-row fallback create re-sends item.payload, built in
  //    executePlan's createPayloads with lead_number from generateLeadNumber.
  const EXCEPTIONS = new Set(['src/pages/Leads.jsx', 'src/lib/leadBulkImport.js']);
  const listFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return d.name === 'node_modules' ? [] : listFiles(p);
    return /\.(jsx?|tsx?)$/.test(d.name) ? [p] : [];
  });
  const rel = (p) => path.relative(REPO_ROOT, p).replace(/\\/g, '/');

  // Text of the innermost enclosing function body up to `index`: walk back over braces to
  // each enclosing block's `{`, and stop at the first whose header is an arrow `=>` or a
  // `function name(...)`. Good enough for this code base (no braces in strings around these calls).
  function enclosingFunctionText(src, index) {
    let depth = 0;
    for (let i = index - 1; i >= 0; i -= 1) {
      const c = src[i];
      if (c === '}') depth += 1;
      else if (c === '{') {
        if (depth > 0) { depth -= 1; continue; }
        const head = src.slice(Math.max(0, i - 300), i);
        if (/=>\s*$/.test(head) || /function\s*[\w$]*\s*\([^()]*\)\s*$/.test(head)) return src.slice(i, index);
      }
    }
    return src.slice(0, index);
  }

  it('L19 every entities.Lead.create( in src/ is preceded in its function by a lead_number assignment or fetchNextLeadNumber', () => {
    const sites = [];
    const missing = [];
    for (const file of listFiles(path.join(REPO_ROOT, 'src'))) {
      const src = fs.readFileSync(file, 'utf8');
      const re = /entities\.Lead\.create\(/g;
      let m;
      while ((m = re.exec(src))) {
        const where = `${rel(file)}:${src.slice(0, m.index).split('\n').length}`;
        sites.push(where);
        if (EXCEPTIONS.has(rel(file))) continue;
        const body = enclosingFunctionText(src, m.index);
        if (!/lead_number|fetchNextLeadNumber/.test(body)) missing.push(where);
      }
    }
    expect(sites.length).toBeGreaterThanOrEqual(6); // the scan really found the call sites
    expect(missing).toEqual([]);
  });

  it('L19 (exception check) Leads.jsx passes the generated lead_number into createMutation.mutate', () => {
    const src = fs.readFileSync(path.join(REPO_ROOT, 'src/pages/Leads.jsx'), 'utf8');
    const i = src.indexOf('createMutation.mutate({');
    expect(i).toBeGreaterThan(-1);
    const end = src.indexOf('});', i);
    expect(src.slice(i, end)).toMatch(/lead_number/);
  });

  it('L19 (exception check) leadBulkImport.js create payloads carry lead_number', () => {
    const src = fs.readFileSync(path.join(REPO_ROOT, 'src/lib/leadBulkImport.js'), 'utf8');
    const i = src.indexOf('const createPayloads');
    expect(i).toBeGreaterThan(-1);
    expect(src.slice(i, src.indexOf('}));', i))).toMatch(/lead_number/);
  });
});

// ------------------------------------------------------------------ L27
describe('L27: full reads instead of "the newest N"', () => {
  const RESEND = { RESEND_API_KEY: 're_test_key' };
  const localNoonIso = (offsetDays = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    d.setHours(12, 0, 0, 0);
    return d.toISOString();
  };
  const filler = (n, status = 'Draft') => Array.from({ length: n }, (_, i) => ({
    id: `q-new-${i}`, quote_number: `TC-N${i}`, status, customer_name: 'FILLER EXAMPLE', created_date: minutesAgo(i + 1),
  }));

  it('L27 notifyPaymentMilestones with more than 2,000 quotes still alerts on an old Sold and an old Sold Paid in Full quote', async () => {
    const old = (id, num, status) => ({
      id, quote_number: num, status, customer_name: 'PAT EXAMPLE', sales_rep_name: 'Test Rep',
      job_start_date: localNoonIso(1), created_date: minutesAgo(100_000),
    });
    const { env, fn } = await setup('notifyPaymentMilestones', {
      secrets: RESEND,
      users: [staff.finance()],
      data: {
        Quote: [...filler(2_100), old('q-old-sold', 'TC-OLD-SOLD', 'Sold'), old('q-old-paid', 'TC-OLD-PAID', 'Sold Paid in Full')],
        QuoteReport: ['q-old-sold', 'q-old-paid'].map((quote_id) => ({
          quote_id, payment_1_amount: 4000, payment_2_amount: 4000, payment_3_amount: 2000, site_visit_date: localNoonIso(-10),
        })),
      },
    });
    const res = await fn.call({}, { anonymous: true });
    expect(res.json).toMatchObject({ success: true, notified: 1, alertCount: 6 });
    const body = env.emails()[0].body;
    expect(body).toContain('TC-OLD-SOLD');
    expect(body).toContain('TC-OLD-PAID');
  }, 60_000);

  // Fake Microsoft Graph for SharePoint lists (same as breadth-admin-sharepoint-github.test.js).
  function graph(env, { lists = {} } = {}) {
    env.onFetch(/graph\.microsoft\.com\/v1\.0\/sites\/root$/, () => ({ json: { siteCollection: { hostname: 'tenant.example.test' } } }));
    env.onFetch(/\/sites\/[^/]+:\/sites\//, () => ({ json: { id: 'site1' } }));
    env.onFetch(/\/sites\/site1\/lists(\?|$)/, (req) => {
      const m = decodeURIComponent(req.url).match(/displayName eq '([^']+)'/);
      if (req.method === 'POST') return { json: { id: `new-${req.json.displayName}` } };
      const all = Object.keys(lists).map((name) => ({ id: `list-${name}`, displayName: name }));
      return { json: { value: m ? all.filter((l) => l.displayName === m[1]) : all } };
    });
    env.onFetch(/\/lists\/list-[^/]+\/items\?/, (req) => {
      const name = decodeURIComponent(req.url).match(/lists\/list-([^/]+)\/items/)[1];
      return { json: { value: (lists[name] || []).map((fields, i) => ({ id: `item-${i}`, fields })) } };
    });
    env.onFetch(/\$batch/, (req) => ({
      json: { responses: req.json.requests.map((r) => ({ id: r.id, status: r.method === 'POST' ? 201 : 200, body: { fields: { id: `sp-${r.body?.fields?.Title}` } } })) },
    }));
  }

  it('L27 exportFinancialReportsToSharePoint includes a sold quote older than the newest 500 sold quotes', async () => {
    const { env, fn } = await setup('exportFinancialReportsToSharePoint', {
      user: staff.admin(),
      data: {
        Quote: [...filler(520, 'Sold'), { id: 'q-old-sold', quote_number: 'TC-OLD', status: 'Sold', customer_name: 'PAT EXAMPLE', total: 11300, created_date: minutesAgo(100_000) }],
        QuoteReport: [{ quote_id: 'q-old-sold', payment_1_amount: 4520, payment_1_verified: true, created_date: minutesAgo(100_000) }],
      },
    });
    graph(env, { lists: { 'Financial Reports': [] } });
    const res = await fn.call({});
    expect(res.status).toBe(200);
    const sent = env.fetchCalls(/\$batch/).flatMap((c) => c.json.requests).map((r) => r.body.fields || r.body);
    expect(sent).toHaveLength(521);
    expect(sent.find((f) => f.QuoteId === 'q-old-sold')).toMatchObject({ QuoteNumber: 'TC-OLD', Payment1Amount: 4520, TotalVerifiedPayments: 4520 });
  }, 60_000);

  it('L27 importSharePointQuotations does not re-import a quotation already on a quote older than the newest 2,000', async () => {
    const { env, fn } = await setup('importSharePointQuotations', {
      user: staff.admin(),
      data: { Quote: [...filler(2_100), { id: 'q-imported-long-ago', sharepoint_id: '7', quote_number: 'SP-7', created_date: minutesAgo(100_000) }] },
    });
    graph(env, { lists: { Quotations: [{ id: 7, Title: 'PAT EXAMPLE', Status: 'Sold', TotalCost: '1000' }] } });
    const res = await fn.call({});
    expect(res.json).toMatchObject({ imported: 0, skipped: 1, total: 1 });
    expect(env.records('Quote').filter((q) => q.sharepoint_id === '7')).toHaveLength(1);
  }, 60_000);
});

// ------------------------------------------------------------------ L17 / L18
describe('L17/L18: the old app domain is gone from app code', () => {
  // Deliberate allow-list: these files recognise the old domain as a published origin.
  const ALLOWED_FILES = new Set(['base44/shared/publishedVersion.ts', 'src/lib/publishedBuild.js']);
  const listFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return d.name === 'node_modules' ? [] : listFiles(p);
    return /\.(jsx?|tsx?|mjs|json|jsonc|html|md)$/.test(d.name) ? [p] : [];
  });

  it("L17/L18 'tricoast-os.base44.app' appears in base44/ and src/ only in the allow-listed files (or on a // comment line)", () => {
    const hits = [];
    for (const top of ['base44', 'src']) {
      for (const file of listFiles(path.join(REPO_ROOT, top))) {
        const relPath = path.relative(REPO_ROOT, file).replace(/\\/g, '/');
        if (ALLOWED_FILES.has(relPath)) continue;
        fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
          if (!line.includes('tricoast-os.base44.app')) return;
          // A comment line that explains the change (e.g. base44/shared/aiCalling.ts) is not a live address.
          if (/^\s*(\/\/|\*|\/\*)/.test(line) && !/https?:\/\/tricoast-os\.base44\.app/.test(line)) return;
          hits.push(`${relPath}:${i + 1}: ${line.trim().slice(0, 120)}`);
        });
      }
    }
    expect(hits).toEqual([]);
  });
});
