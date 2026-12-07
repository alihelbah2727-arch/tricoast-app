// Data-integrity tests: rough materials save and the two "ready for scheduling" checks.
//
// Functions covered:
//   saveRoughMaterials (homeDepotPriceLookup cache + LLM fallback, roughMaterialConfidence,
//     pmRoughMaterialsNotify), checkSchedulingReadiness, notifySchedulingIfMaterialsComplete
// Finding IDs: D12 (two readiness owners that disagree; runs for unsold quotes; a
//   notification on every run), D21 (re-save deletes already-ordered rough lines),
//   A5 (unverified sender domain).
//
// Plain English: the rough-materials list is saved to the job's material order and
// the PM is told it is ready. A job is "ready to schedule" only when the deposit is
// verified, the contract signed, scope and photos attached and online materials
// have ETAs. These tests check the exact records and notifications written, and
// show where the second readiness function marks jobs ready without those checks.
//
// All data is synthetic (example.test, made-up SKUs and customers).
import { describe, expect, it } from 'vitest';
import { daysAgo, setup, staff, useHarness } from './_helpers.js';

useHarness();

// ─────────────────────────────────────────────────────────────── saveRoughMaterials
describe('saveRoughMaterials', () => {
  const quote = (o = {}) => ({ id: 'q1', quote_number: 'TC-500', customer_name: 'Pat Example', renovation_type: '3PC Bathroom', project_manager_email: 'pm@example.test', project_manager_name: 'Test PM', ...o });
  const items = () => ([
    { description: 'Cement board 1/2in', sku: '1000111', store_qty: 6, shop_qty: 2, unit: 'sheet', unit_price: '35.44', notes: '' },
    { description: 'Mystery fastener', sku: '', store_qty: 1, unit: 'box', unit_price: 12, notes: 'GUESSED from photo' },
  ]);
  const opts = (o = {}) => ({ user: staff.pm(), secrets: { RESEND_API_KEY: 're_test_key' }, data: { Quote: [quote()], ...(o.data || {}) }, ...o.extra });
  const body = (o = {}) => ({ customer_name: 'Pat Example', quote_id: 'q1', quote_number: 'TC-500', materials: items(), ...o });

  it('saves the list, items and Rough material-order lines with graded confidence, and tells the PM', async () => {
    const { env, fn } = await setup('saveRoughMaterials', opts());
    const res = await fn.call(body());
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ success: true, materials_written: 2, message: 'Saved 2 rough material items for Pat Example' });

    const list = env.records('RoughMaterialList')[0];
    expect(list).toMatchObject({ quote_id: 'q1', quote_number: 'TC-500', customer_name: 'Pat Example', status: 'final', item_count: 2 });
    const snap = JSON.parse(list.original_snapshot);
    expect(snap[0]).toMatchObject({ unit_price: 35.44, confidence: 'high' });
    expect(snap[1]).toMatchObject({ confidence: 'low' });

    const roughItems = env.records('RoughMaterialItem');
    expect(roughItems.map((r) => [r.sort_order, r.unit_price, r.confidence])).toEqual([[0, 35.44, 'high'], [1, 12, 'low']]);

    const [order] = env.records('MaterialOrder');
    // M05 fix: the order's saved total now follows its lines (was left at 0)
    expect(order).toMatchObject({ order_number: 'TC-500', quote_id: 'q1', status: 'Incomplete' });
    expect(order.total_amount).toBe(Math.round(env.records('MaterialLineItem').filter((l) => l.material_order_id === order.id).reduce((a, l) => a + l.total_allowance, 0) * 100) / 100);
    expect(res.json.material_order_id).toBe(order.id);
    const lines = env.records('MaterialLineItem');
    expect(lines[0]).toMatchObject({
      material_order_id: order.id, material_type: 'Rough', rough_material_list_id: list.id, material: 'Cement board 1/2in',
      sku: '1000111', quantity: 8, unit_price: 35.44, material_allowance: 35.44, source: 'Stock', needs_review: false,
    });
    expect(lines[0].total_allowance).toBeCloseTo(283.52, 2);
    expect(lines[1]).toMatchObject({ needs_review: true, review_reason: expect.stringMatching(/missing SKU/) });
    // Rough lines are linked by material order only, never to the quote's finished-materials tab.
    expect(lines.every((l) => l.quote_id === undefined)).toBe(true);

    expect(env.records('Quote')[0].rough_materials_generated_at).toEqual(expect.any(String));
    const [mail] = env.emails();
    expect(mail.to).toEqual(['pm@example.test']);
    expect(mail.subject).toBe('Action Required: Rough Materials Ready for Review — TC-500 (Pat Example)');
    expect(res.json.notify).toMatchObject({ pm_notified: 'pm@example.test' });
  });

  it('re-saving replaces the earlier Rough lines on the same order but keeps finished-material lines', async () => {
    const { env, fn } = await setup('saveRoughMaterials', opts({
      data: {
        MaterialOrder: [{ id: 'mo1', order_number: 'TC-500', quote_id: 'q1' }],
        MaterialLineItem: [
          { id: 'old-rough', material_order_id: 'mo1', material_type: 'Rough', material: 'Old item' },
          { id: 'finished', material_order_id: 'mo1', material_type: 'Finished', material: 'Vanity' },
        ],
      },
    }));
    await fn.call(body());
    const ids = env.records('MaterialLineItem').map((l) => l.id);
    expect(ids).not.toContain('old-rough');
    expect(ids).toContain('finished');
    expect(env.records('MaterialLineItem').filter((l) => l.material_type === 'Rough')).toHaveLength(2);
    expect(env.records('MaterialOrder')).toHaveLength(1);
  });

  it('falls back to the order number to find an existing material order', async () => {
    const { env, fn } = await setup('saveRoughMaterials', opts({ data: { MaterialOrder: [{ id: 'mo-by-num', order_number: 'TC-500' }] } }));
    expect((await fn.call(body())).json.material_order_id).toBe('mo-by-num');
    expect(env.records('MaterialOrder')).toHaveLength(1);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D21: a rough line that was already ordered and received survives a re-save', async () => {
    const { env, fn } = await setup('saveRoughMaterials', opts({
      data: {
        MaterialOrder: [{ id: 'mo1', order_number: 'TC-500', quote_id: 'q1' }],
        MaterialLineItem: [{ id: 'ordered', material_order_id: 'mo1', material_type: 'Rough', material: 'Ordered board', online_order_status: 'Delivered', received_on_site: true }],
      },
    }));
    await fn.call(body());
    expect(env.records('MaterialLineItem').map((l) => l.id)).toContain('ordered');
  });

  it('backfills a missing price from the fresh price cache, and flags one it cannot find', async () => {
    const { env, fn } = await setup('saveRoughMaterials', opts({
      data: { MaterialPriceCache: [{ sku: '1000111', unit_price: 19.99, product_name: 'Board', fetched_at: daysAgo(1) }] },
      extra: { integrations: { InvokeLLM: () => ({ found: false }) } },
    }));
    const res = await fn.call(body({ materials: [
      { description: 'Board', sku: '1000111', store_qty: 1, unit_price: null },
      { description: 'Unknown widget', sku: '', store_qty: 1, unit_price: 0 },
    ] }));
    expect(res.status).toBe(200);
    const [a, b] = env.records('RoughMaterialItem');
    expect(a.unit_price).toBe(19.99);
    expect(b.unit_price).toBe(0);
    expect(b.notes).toBe('PRICE NOT FOUND — SKU REQUIRED');
    expect(b.confidence).toBe('low');
    // Flash then Pro model tried for the unknown item; the cached one never reached the LLM.
    expect(env.integrationCalls('InvokeLLM').map((c) => c.args.model)).toEqual(['gemini_3_flash', 'gemini_3_1_pro']);
  });

  it('a price found by the LLM web search is used and cached for next time', async () => {
    const { env, fn } = await setup('saveRoughMaterials', opts({
      extra: { integrations: { InvokeLLM: () => ({ found: true, unit_price: 7.25, product_name: 'Screws 1lb' }) } },
    }));
    await fn.call(body({ materials: [{ description: 'Screws', sku: '2000222', store_qty: 2, unit_price: 0 }] }));
    expect(env.records('RoughMaterialItem')[0].unit_price).toBe(7.25);
    expect(env.records('MaterialPriceCache')[0]).toMatchObject({ sku: '2000222', unit_price: 7.25, product_name: 'Screws 1lb' });
  });

  it('without a quote id it saves the list only (no material order, no PM e-mail)', async () => {
    const { env, fn } = await setup('saveRoughMaterials', opts());
    const res = await fn.call({ customer_name: 'Walk-in Example', materials: items() });
    expect(res.json.message).toBe('Saved 2 rough material items for Walk-in Example (no MaterialOrder linked)');
    expect(env.records('MaterialOrder')).toEqual([]);
    expect(env.records('MaterialLineItem')).toEqual([]);
    expect(env.emails()).toEqual([]);
  });

  it('with no PM assigned it alerts the admins to assign one', async () => {
    const { env, fn } = await setup('saveRoughMaterials', opts({
      data: { Quote: [quote({ project_manager_email: '' })] },
      extra: { users: [staff.admin(), staff.rep()] },
    }));
    await fn.call(body());
    const [mail] = env.emails();
    expect(mail.to).toEqual(['admin@example.test']);
    expect(mail.subject).toMatch(/Assign PM for TC-500 \(Pat Example\)/);
  });

  it('does not re-stamp a quote whose rough list was already generated', async () => {
    const { env, fn } = await setup('saveRoughMaterials', opts({ data: { Quote: [quote({ rough_materials_generated_at: '2026-01-01T00:00:00.000Z' })] } }));
    await fn.call(body());
    expect(env.records('Quote')[0].rough_materials_generated_at).toBe('2026-01-01T00:00:00.000Z');
    expect(env.writes('Quote')).toEqual([]);
  });

  it('rejects a missing customer name or an empty list, and an anonymous caller', async () => {
    const { env, fn } = await setup('saveRoughMaterials', opts());
    expect((await fn.call(body({ customer_name: '' }))).status).toBe(400);
    expect((await fn.call(body({ materials: [] }))).status).toBe(400);
    expect((await fn.call(body(), { anonymous: true })).status).toBeGreaterThanOrEqual(400);
    expect(env.writes()).toEqual([]);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: zero quantities', () => {
    it('an item with store and shop quantity 0 is written to the order as quantity 1', async () => {
      const { env, fn } = await setup('saveRoughMaterials', opts());
      await fn.call(body({ materials: [{ description: 'Optional trim', sku: '3000333', store_qty: 0, shop_qty: 0, unit_price: 10 }] }));
      expect(env.records('MaterialLineItem')[0]).toMatchObject({ quantity: 1, total_allowance: 10 });
      expect(env.records('RoughMaterialItem')[0]).toMatchObject({ store_qty: 0, shop_qty: 0, confidence: 'medium' });
    });
  });
});

// ─────────────────────────────────────────────────────────── checkSchedulingReadiness
describe('checkSchedulingReadiness', () => {
  const ready = (o = {}) => ({
    Quote: [{ id: 'q1', quote_number: 'TC-700', customer_name: 'Pat Example', status: 'Sold', customer_signature_date: '2026-11-01', sales_rep_email: 'rep@example.test', ...o.quote }],
    QuoteReport: [{ quote_id: 'q1', payment_1_verified: true }],
    ServiceLineItem: [{ quote_id: 'q1', line_item_name: 'Demo' }],
    QuoteAttachment: [{ quote_id: 'q1', file_url: 'https://fake-files.test/site.jpg' }],
    MaterialLineItem: [{ quote_id: 'q1', source: 'Online', eta: '2026-12-01' }, { quote_id: 'q1', source: 'Stock' }],
    ...o.data,
  });

  it('a sold job with deposit, signature, scope, photos and ETAs is marked ready and scheduling is told', async () => {
    const { env, fn } = await setup('checkSchedulingReadiness', { data: ready() });
    const res = await fn.call({ quote_id: 'q1' }, { anonymous: true });
    expect(res.json).toMatchObject({ quote_id: 'q1', is_ready: true, missing: [] });
    expect(res.json.checks).toEqual({ payment_1_verified: true, has_signed_contract: true, has_scope_items: true, has_attachments: true, online_materials_have_eta: true });
    expect(env.records('Quote')[0]).toMatchObject({ scheduling_ready: true, scheduling_ready_missing: null });
    const [n] = env.records('Notification');
    expect(n).toMatchObject({ user_email: 'scheduling', quote_id: 'q1', type: 'scheduling', read: false });
    expect(n.message).toContain('Pat Example (TC-700) is ready to schedule');
  });

  it('lists every missing piece and tells the rep instead', async () => {
    const { env, fn } = await setup('checkSchedulingReadiness', {
      data: {
        Quote: [{ id: 'q1', quote_number: 'TC-701', customer_name: 'Pat Example', status: 'Sold', sales_rep_email: 'rep@example.test' }],
        MaterialLineItem: [{ quote_id: 'q1', source: 'Online' }, { quote_id: 'q1', source: 'Online', eta: '' }],
      },
    });
    const res = await fn.call({ data: { quote_id: 'q1' } }, { anonymous: true });
    expect(res.json.missing).toEqual(['payment 1 verified', 'signed contract', 'scope line items', 'site photos or drawings', 'ETA missing for 2 online material(s)']);
    expect(env.records('Quote')[0]).toMatchObject({ scheduling_ready: false, scheduling_ready_missing: 'payment 1 verified, signed contract, scope line items, site photos or drawings, ETA missing for 2 online material(s)' });
    const [n] = env.records('Notification');
    expect(n.user_email).toBe('rep@example.test');
    expect(n.message).toMatch(/is missing: payment 1 verified/);
  });

  it('an AFS add-on inherits the deposit verification from its parent job', async () => {
    const data = ready({ quote: { parent_quote_id: 'parent' } });
    data.QuoteReport = [{ quote_id: 'parent', payment_1_verified: false, addon_payment_verified: true }];
    const { fn } = await setup('checkSchedulingReadiness', { data });
    const res = await fn.call({ event: { entity_id: 'q1' } }, { anonymous: true });
    expect(res.json.checks.payment_1_verified).toBe(true);
    expect(res.json.is_ready).toBe(true);
  });

  it('400 without a quote id, 404 for an unknown quote, nothing written', async () => {
    const { env, fn } = await setup('checkSchedulingReadiness', { data: ready() });
    expect((await fn.call({}, { anonymous: true })).status).toBe(400);
    expect((await fn.call({ quote_id: 'nope' }, { anonymous: true })).status).toBe(404);
    expect(env.writes()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D12: an unsold (Draft) quote is not evaluated and nobody is notified', async () => {
    const { env, fn } = await setup('checkSchedulingReadiness', { data: ready({ quote: { status: 'Draft' } }) });
    await fn.call({ quote_id: 'q1' }, { anonymous: true });
    expect(env.records('Notification')).toEqual([]);
    expect(env.writes('Quote')).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D12: re-running for an unchanged job does not send a second identical notification', async () => {
    const { env, fn } = await setup('checkSchedulingReadiness', { data: ready({ data: { QuoteAttachment: [] } }) });
    await fn.call({ quote_id: 'q1' }, { anonymous: true });
    await fn.call({ quote_id: 'q1' }, { anonymous: true });
    expect(env.records('Notification')).toHaveLength(1);
  });
});

// ─────────────────────────────────────────────── notifySchedulingIfMaterialsComplete
describe('notifySchedulingIfMaterialsComplete', () => {
  const users = [staff.scheduling(), staff.poOrderer(), staff.admin(), staff.rep(), staff.finance()];
  const data = (o = {}) => ({
    Quote: [{ id: 'q1', quote_number: 'TC-800', customer_name: 'Pat Example', status: 'Sold', sales_rep_name: 'Test Rep', total: 11300, tax_rate: 13, ...o.quote }],
    MaterialLineItem: [
      { quote_id: 'q1', material: 'Tile', sku: 'T-1', unit_price: 4.5, quantity: 40, source: 'Stock' },
      { quote_id: 'q1', material: 'Vanity', sku: 'V-1', unit_price: 899, quantity: 1, source: 'Online' },
    ],
    ServiceLineItem: [{ quote_id: 'q1', category: 'Plumbing', line_item_name: 'Rough-in', unit_price: 1200, total_price: 1200 }],
    ...o.data,
  });
  const go = async (o = {}) => {
    const { env, fn } = await setup('notifySchedulingIfMaterialsComplete', { users, secrets: { RESEND_API_KEY: 're_test_key' }, data: data(o) });
    const res = await fn.call({ event: { type: 'update' }, data: { quote_id: 'q1' } }, { anonymous: true });
    return { env, fn, res };
  };

  it('when every material has name, SKU and price, marks the sold job ready and tells scheduling, PO and admin', async () => {
    const { env, res } = await go();
    expect(res.json).toMatchObject({ status: 'success', message: 'Notified 3 eligible user(s) for quote TC-800.' });
    expect(env.records('Quote')[0]).toMatchObject({ status: 'Sold', scheduling_ready: true, scheduling_notified: true });
    expect(env.records('Notification').map((n) => n.user_email).sort()).toEqual(['admin@example.test', 'po@example.test', 'scheduling@example.test']);
    const mails = env.emails();
    expect(mails.flatMap((m) => m.to).sort()).toEqual(['admin@example.test', 'po@example.test', 'scheduling@example.test']);
    expect(mails[0].subject).toBe('Ready for Scheduling — Quote #TC-800 — Pat Example');
    expect(mails[0].body).toContain('$180.00'); // 40 x 4.50 row total
    expect(mails[0].body).toContain('$11300.00');
  });

  it('copies the global CC list with a [CC] subject', async () => {
    const { env } = await go({ data: { AppSettings: [{ key: 'notification_cc_emails', value: JSON.stringify(['ops@example.test']) }] } });
    const cc = env.emails().find((m) => m.to.includes('ops@example.test'));
    expect(cc.subject).toBe('[CC] Ready for Scheduling — Quote #TC-800 — Pat Example');
  });

  it('respects the notification rule: disabled → nobody; roles → only those roles (quote still marked)', async () => {
    const off = await go({ data: { NotificationRule: [{ notification_key: 'scheduling_if_materials_complete', enabled: false }] } });
    expect(off.env.records('Notification')).toEqual([]);
    expect(off.env.emails()).toEqual([]);
    expect(off.env.records('Quote')[0].scheduling_notified).toBe(true);
    const some = await go({ data: { NotificationRule: [{ notification_key: 'scheduling_if_materials_complete', enabled: true, enabled_roles: ['scheduling'] }] } });
    expect(some.env.records('Notification').map((n) => n.user_email)).toEqual(['scheduling@example.test']);
  });

  it.each([
    ['an unsold quote', { quote: { status: 'Sent' } }, 'Notification only sent for Sold quotes.'],
    ['a quote already notified', { quote: { scheduling_notified: true } }, 'Scheduling already notified for this quote.'],
    ['a quote with no materials', { data: { MaterialLineItem: [] } }, 'No materials found.'],
    ['a material missing its SKU', { data: { MaterialLineItem: [{ quote_id: 'q1', material: 'Tile', sku: ' ', unit_price: 4 }] } }, 'Not all materials have name, SKU, and unit price.'],
    ['a material priced at 0', { data: { MaterialLineItem: [{ quote_id: 'q1', material: 'Tile', sku: 'T-1', unit_price: 0 }] } }, 'Not all materials have name, SKU, and unit price.'],
  ])('skips %s without writing anything', async (_n, o, message) => {
    const { env, res } = await go(o);
    expect(res.json).toEqual({ status: 'skipped', message });
    expect(env.writes()).toEqual([]);
    expect(env.emails()).toEqual([]);
  });

  it('skips a payload without a quote id', async () => {
    const { env, fn } = await setup('notifySchedulingIfMaterialsComplete', { users });
    expect((await fn.call({ data: {} }, { anonymous: true })).json.status).toBe('skipped');
    expect(env.writes()).toEqual([]);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: which sold statuses count', () => {
    it('a "Sold Paid in Full" job is never announced as ready for scheduling', async () => {
      const { res } = await go({ quote: { status: 'Sold Paid in Full' } });
      expect(res.json.message).toBe('Notification only sent for Sold quotes.');
    });
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D12: a job without a verified deposit or signature is not marked scheduling_ready', async () => {
    const { env } = await go(); // no QuoteReport, no customer_signature_date
    expect(env.records('Quote')[0].scheduling_ready).not.toBe(true);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A5: the alerts are sent from the verified tricoast-os.com domain', async () => {
    const { env } = await go();
    for (const m of env.emails()) expect(m.raw.from).toMatch(/@tricoast-os\.com>?$/);
  });
});
