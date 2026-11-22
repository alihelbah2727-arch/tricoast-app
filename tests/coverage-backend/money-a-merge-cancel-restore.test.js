// Merging, cancelling and restoring quotes; logging material returns.
//
// Functions covered: mergeQuotes, cancelQuote, restoreQuote, processReturn
//   (with base44/shared/quoteArchive.ts and afsAlerts.ts through them).
// Finding IDs: D26 (anyone can merge, sold status overwritten), D16, M6
//   (`tax_rate || 13`), M12 (no rounding to cents), M16 (commission reset),
//   D18 (cancel has no sold/paid/locked check), M38 (returns not validated).
//
// Plain English: merging copies every line of every source quote into one new
// quote, prices materials with the 1.55 markup (raw cost for Tile Install),
// recomputes the totals and marks the sources "Merged". Cancelling a job closes
// the lead, cancels unordered purchase orders and sends ordered ones to finance
// for a void/credit. Restoring brings an archived quote tree back. Returns
// create a COGS credit and tell finance. These tests check those amounts,
// records and recipients, and pin the known gaps.
// Synthetic data only.
import { describe, expect, it } from 'vitest';
import { setup, staff, useHarness } from './_helpers.js';

useHarness();

// ------------------------------------------------------------------ merge
const mergeData = (over = {}) => ({
  Quote: [
    { id: 'qa', quote_number: 'TC-A', status: 'Sent', renovation_type: '3PC Bathroom', lead_id: 'La', customer_name: 'Test Customer', sales_rep_email: 'rep@example.test', tax_rate: 13, notes: 'Main bath', permit_enabled: true, permit_amount: 300, ...over.qa },
    { id: 'qb', quote_number: 'TC-B', status: 'Draft', renovation_type: 'Tile Install', lead_id: 'Lb', tax_rate: 5, contingency_enabled: true, contingency_amount: 200, notes: 'Hall tile', ...over.qb },
  ],
  ServiceLineItem: [
    { quote_id: 'qa', line_item_name: 'Demolition', service_type: 'Labour', total_price: 1000, scope_description: JSON.stringify({ Labour: 'remove tub', Plumbing: 'cap lines' }) },
    { quote_id: 'qa', line_item_name: 'Optional niche', total_price: 400, is_optional: true },
    { quote_id: 'qb', line_item_name: 'Tile setting', service_type: 'Labour', total_price: 2000 },
  ],
  MaterialLineItem: [
    { quote_id: 'qa', material: 'Vanity', unit_price: 100, quantity: 2 }, // 200 * 1.55 = 310
    { quote_id: 'qa', material: 'Allowance tile', unit_price: 0, material_allowance: 50, quantity: 1 }, // 77.5
    { quote_id: 'qa', material: 'Credit', unit_price: -40, quantity: 1 }, // -40, no markup
    { quote_id: 'qa', material: 'Archived', unit_price: 999, source: 'AFS Archive' }, // never copied
    { quote_id: 'qb', material: 'Porcelain', unit_price: 10, quantity: 10 }, // Tile Install: 100 at cost
  ],
  QuoteReport: [{ quote_id: 'qa', site_visit_date: '2026-11-02', site_visit_time_window: 'AM' }],
  Lead: [{ id: 'La' }, { id: 'Lb', booking_id: 'HD-777' }],
  QuoteAttachment: [{ quote_id: 'qa', file_url: 'https://fake-files.test/a.jpg' }, { quote_id: 'qb', file_url: 'https://fake-files.test/b.jpg' }],
});

describe('mergeQuotes', () => {
  it('copies every line, prices materials per source (1.55 markup, Tile at cost), recomputes totals and marks sources Merged', async () => {
    const { env, fn } = await setup('mergeQuotes', { user: staff.salesManager(), data: mergeData() });
    const res = await fn.call({ quoteIds: ['qa', 'qb'] });
    expect(res.status).toBe(200);
    const merged = env.records('Quote').find((q) => q.id === res.json.mergedQuoteId);
    // services 1000 + 2000 (optional excluded); materials 310 + 77.5 - 40 + 100 = 447.5
    expect(merged).toMatchObject({
      status: 'New',
      service_total: 3000,
      material_total: 447.5,
      permit_amount: 300, permit_enabled: true,
      contingency_amount: 200, contingency_enabled: true,
      subtotal: 3947.5,
      tax_rate: 13, // primary quote's rate
      lead_id: 'Lb', // the lead carrying the Home Depot booking id wins
      site_visit_date: '2026-11-02',
      merged_from_quote_ids: ['qa', 'qb'],
      notes: '[TC-A]: Main bath\n\n[TC-B]: Hall tile',
    });
    expect(merged.tax_amount).toBeCloseTo(513.175, 6);
    expect(merged.total).toBeCloseTo(4460.675, 6);
    expect(merged.quote_number).toMatch(/^Q\d{6}-\d{4}$/);

    const lines = env.records('ServiceLineItem').filter((s) => s.quote_id === merged.id);
    expect(lines.map((l) => [l.line_item_name, l.source_quote_id, l.source_renovation_type]).sort()).toEqual([
      ['Demolition', 'qa', '3PC Bathroom'], ['Optional niche', 'qa', '3PC Bathroom'], ['Tile setting', 'qb', 'Tile Install'],
    ]);
    // Scope text is trimmed to the line's own trade.
    expect(JSON.parse(lines.find((l) => l.line_item_name === 'Demolition').scope_description)).toEqual({ Labour: 'remove tub' });
    const mats = env.records('MaterialLineItem').filter((m) => m.quote_id === merged.id);
    expect(mats.map((m) => m.material).sort()).toEqual(['Allowance tile', 'Credit', 'Porcelain', 'Vanity']);
    expect(env.records('QuoteReport').find((r) => r.quote_id === merged.id)).toMatchObject({ site_visit_date: '2026-11-02', site_visit_time_window: 'AM', lead_id: 'Lb' });
    expect(env.records('QuoteAttachment').filter((a) => a.quote_id === merged.id)).toHaveLength(2);
    expect(env.records('Quote').filter((q) => ['qa', 'qb'].includes(q.id)).map((q) => q.status)).toEqual(['Merged', 'Merged']);
  });

  it('refuses fewer than 2 quotes (400), unknown ids (404) and sources already merged (400) without writing', async () => {
    const { env, fn } = await setup('mergeQuotes', { user: staff.salesManager(), data: mergeData({ qb: { status: 'Merged' } }) });
    expect((await fn.call({ quoteIds: ['qa'] })).status).toBe(400);
    expect((await fn.call({ quoteIds: ['qa', 'zz'] })).status).toBe(404);
    const res = await fn.call({ quoteIds: ['qa', 'qb'] });
    expect(res.status).toBe(400);
    expect(res.json.error).toMatch(/Already merged into another quote: TC-B/);
    expect(env.writes()).toEqual([]);
  });

  it('an anonymous caller cannot merge', async () => {
    const { env, fn } = await setup('mergeQuotes', { data: mergeData() });
    expect((await fn.call({ quoteIds: ['qa', 'qb'] }, { anonymous: true })).status).toBeGreaterThanOrEqual(400);
    expect(env.writes()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D26: a subcontractor cannot merge (and thereby un-sell) quotes', async () => {
    const { env, fn } = await setup('mergeQuotes', { user: staff.subcontractor(), data: mergeData({ qa: { status: 'Sold' } }) });
    const res = await fn.call({ quoteIds: ['qa', 'qb'] });
    expect(res.status).toBe(403);
    expect(env.records('Quote').find((q) => q.id === 'qa').status).toBe('Sold');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG M6: a tax-exempt (0%) primary quote is merged with 0 tax, not 13%', async () => {
    const { env, fn } = await setup('mergeQuotes', { user: staff.admin(), data: mergeData({ qa: { tax_rate: 0 } }) });
    const res = await fn.call({ quoteIds: ['qa', 'qb'] });
    const merged = env.records('Quote').find((q) => q.id === res.json.mergedQuoteId);
    expect(merged.tax_rate).toBe(0);
    expect(merged.tax_amount).toBe(0);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG M12: merged tax and total are stored rounded to cents', async () => {
    const { env, fn } = await setup('mergeQuotes', {
      user: staff.admin(),
      data: { Quote: [{ id: 'q1', tax_rate: 13 }, { id: 'q2' }], ServiceLineItem: [{ quote_id: 'q1', line_item_name: 'A', total_price: 333.33 }] },
    });
    const res = await fn.call({ quoteIds: ['q1', 'q2'] });
    const merged = env.records('Quote').find((q) => q.id === res.json.mergedQuoteId);
    expect(merged.tax_amount).toBe(43.33); // today 43.3329
    expect(merged.total).toBe(376.66);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: merging sold jobs, management fee, commission (rules 5, 9, 12)', () => {
    it('a sales rep can merge a Sold job; it becomes "Merged" with no record of having been Sold (D26/D16)', async () => {
      const { env, fn } = await setup('mergeQuotes', { user: staff.rep(), data: mergeData({ qa: { status: 'Sold' } }) });
      const res = await fn.call({ quoteIds: ['qa', 'qb'] });
      expect(res.status).toBe(200);
      expect(env.records('Quote').find((q) => q.id === 'qa').status).toBe('Merged');
      const merged = env.records('Quote').find((q) => q.id === res.json.mergedQuoteId);
      expect(merged).toMatchObject({ status: 'New', commission_amount: 0 });
    });

    it('the management fee is stored on the merged quote but not added to its subtotal or total', async () => {
      const { env, fn } = await setup('mergeQuotes', {
        user: staff.admin(),
        data: { Quote: [{ id: 'q1', tax_rate: 10, management_fee_enabled: true, management_fee: 100 }, { id: 'q2', management_fee: 50 }], ServiceLineItem: [{ quote_id: 'q1', line_item_name: 'A', total_price: 1000 }] },
      });
      const res = await fn.call({ quoteIds: ['q1', 'q2'] });
      const merged = env.records('Quote').find((q) => q.id === res.json.mergedQuoteId);
      expect(merged).toMatchObject({ management_fee_enabled: true, management_fee: 150, subtotal: 1000, tax_amount: 100, total: 1100 });
    });
  });
});

// ------------------------------------------------------------------ cancel
const cancelData = (q = {}) => ({
  Quote: [{ id: 'q1', quote_number: 'TC-7001', status: 'Sent', is_active: true, lead_id: 'L1', notes: 'Customer prefers mornings', trade_start_dates: { Plumbing: '2026-12-01' }, ...q }],
  Lead: [{ id: 'L1', status: 'Quoted' }],
  MaterialOrder: [
    { id: 'po-pending', quote_id: 'q1', order_number: 'PO-1', po_status: 'Pending' },
    { id: 'po-ordered', quote_id: 'q1', order_number: 'PO-2', po_status: 'Ordered', notes: 'Ship to site' },
  ],
});

describe('cancelQuote', () => {
  it('cancels the quote, closes the lead, rejects unordered POs and sends ordered POs to finance for void/credit', async () => {
    const { env, fn } = await setup('cancelQuote', { user: staff.contractAdmin(), data: cancelData() });
    const res = await fn.call({ quote_id: 'q1', cancellation_reason: 'Customer moved', cancellation_reason_category: 'Customer' });
    expect(res.json).toEqual({ success: true, message: 'Quote cancelled successfully', quote_number: 'TC-7001', pos_auto_cancelled: 1, pos_void_workflow: 1 });

    const q = env.records('Quote')[0];
    expect(q).toMatchObject({ status: 'Cancelled', is_active: false, cancelled_by: 'contracts@example.test', cancellation_reason: 'Customer moved', cancellation_reason_category: 'Customer', trade_start_dates: {} });
    expect(q.notes).toMatch(/^Customer prefers mornings\n\n\[Cancelled on \d{4}-\d{2}-\d{2} by contracts@example\.test\]\nReason: Customer moved$/);
    expect(env.records('Lead')[0]).toMatchObject({ status: 'No Opportunity', closing_reason_category: 'Project Cancelled', closing_reason_notes: 'Customer moved' });

    const [pending, ordered] = env.records('MaterialOrder');
    expect(pending).toMatchObject({ status: 'Incomplete', approval_status: 'rejected', approval_notes: expect.stringMatching(/^Auto-cancelled: linked job TC-7001/) });
    expect(ordered).toMatchObject({ po_status: 'Ordered', approval_status: 'pending_approval', approval_requested_by: 'contracts@example.test', notes: expect.stringMatching(/^Ship to site\n\nVOID\/CREDIT REQUIRED/) });
    expect(env.records('POAuditLog')).toEqual([expect.objectContaining({ po_id: 'po-ordered', action: 'approval_requested', description: expect.stringContaining('"Ordered" status') })]);
    expect(env.records('QuoteActivityLog')[0].description).toBe('Quote cancelled by contracts@example.test. Reason: Customer moved. POs auto-cancelled: 1. POs flagged for void/credit: 1.');
  });

  it('without a reason the note says "Not provided" and the lead gets the default note', async () => {
    const { env, fn } = await setup('cancelQuote', { user: staff.finance(), data: cancelData({ notes: '', trade_start_dates: {} }) });
    await fn.call({ quote_id: 'q1' });
    expect(env.records('Quote')[0].notes).toMatch(/^\[Cancelled on .* by finance@example\.test\]\nReason: Not provided$/);
    expect(env.records('Lead')[0].closing_reason_notes).toBe('Project cancelled by customer');
  });

  it('refuses reps, sales managers and anonymous callers, and a missing quote id', async () => {
    for (const u of [staff.rep(), staff.salesManager()]) {
      const { env, fn } = await setup('cancelQuote', { user: u, data: cancelData() });
      expect((await fn.call({ quote_id: 'q1' })).status).toBe(403);
      expect(env.writes()).toEqual([]);
    }
    const { env, fn } = await setup('cancelQuote', { user: staff.admin(), data: cancelData() });
    expect((await fn.call({ quote_id: 'q1' }, { anonymous: true })).status).toBeGreaterThanOrEqual(400);
    expect((await fn.call({})).status).toBe(400);
    expect(env.writes()).toEqual([]);
  });

  it('cancelling an AFS add-on alerts project management and scheduling (not the person cancelling)', async () => {
    const { env, fn } = await setup('cancelQuote', {
      user: staff.admin(),
      users: [staff.pm(), staff.scheduling(), staff.rep(), staff.subcontractor()],
      data: {
        Quote: [
          { id: 'parent', quote_number: 'TC-P', customer_name: 'Test Customer', status: 'Sold' },
          { id: 'afs', quote_number: 'TC-AFS', status: 'Pending', renovation_type: 'AFS Add-on', parent_quote_id: 'parent', total: -250 },
        ],
      },
    });
    await fn.call({ quote_id: 'afs', cancellation_reason: 'Customer kept original tile' });
    const notes = env.records('Notification');
    expect(notes.map((n) => n.user_email).sort()).toEqual(['pm@example.test', 'scheduling@example.test']);
    expect(notes[0]).toMatchObject({ type: 'afs_change', afs_action: 'cancelled', quote_id: 'parent', afs_addon_id: 'afs' });
    expect(notes[0].message).toBe('📝 AFS cancelled for Test Customer (TC-P) · change order TC-AFS · -$250.00. Review the updated scope.');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D18: a Sold job whose contract value is locked cannot be cancelled', async () => {
    const { env, fn } = await setup('cancelQuote', { user: staff.admin(), data: cancelData({ status: 'Sold', contract_value_locked: true }) });
    const res = await fn.call({ quote_id: 'q1', cancellation_reason: 'test' });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(env.records('Quote')[0].status).toBe('Sold');
  });
});

// ------------------------------------------------------------------ restore
describe('restoreQuote', () => {
  const data = {
    Quote: [
      { id: 'q1', is_deleted: true, deleted_at: '2026-10-01T00:00:00.000Z', deleted_by: 'admin@example.test' },
      { id: 'q1-addon', parent_quote_id: 'q1', is_deleted: true, deleted_by: 'admin@example.test' },
      { id: 'q1-addon-addon', parent_quote_id: 'q1-addon', is_deleted: true },
      { id: 'other', is_deleted: true },
    ],
  };

  it('an admin restores the quote and its whole add-on tree (and nothing else), with an audit entry', async () => {
    const { env, fn } = await setup('restoreQuote', { user: staff.admin(), data });
    const res = await fn.call({ quote_id: ' q1 ' });
    expect(res.json).toMatchObject({ success: true, restored: 3 });
    expect(res.json.ids.sort()).toEqual(['q1', 'q1-addon', 'q1-addon-addon']);
    const byId = Object.fromEntries(env.records('Quote').map((q) => [q.id, q]));
    for (const id of ['q1', 'q1-addon', 'q1-addon-addon']) expect(byId[id]).toMatchObject({ is_deleted: false, deleted_at: null, deleted_by: null });
    expect(byId.other.is_deleted).toBe(true);
    expect(env.records('QuoteActivityLog')[0].description).toBe('Quote restored from Deleted Archive by admin@example.test. 3 quote(s) in tree.');
  });

  it('non-admins get 403, a blank id 400, and nothing changes', async () => {
    const { env, fn } = await setup('restoreQuote', { user: staff.finance(), data });
    expect((await fn.call({ quote_id: 'q1' })).status).toBe(403);
    expect((await fn.call({ quote_id: 'q1' }, { anonymous: true })).status).toBeGreaterThanOrEqual(400);
    expect(env.writes()).toEqual([]);
    const admin = await setup('restoreQuote', { user: staff.admin(), data });
    expect((await admin.fn.call({ quote_id: '  ' })).status).toBe(400);
    expect(admin.env.writes()).toEqual([]);
  });
});

// ------------------------------------------------------------------ returns
describe('processReturn', () => {
  const data = {
    MaterialOrder: [{ id: 'po1', order_number: 'PO-100', customer_name: 'Test Customer' }],
    MaterialLineItem: [{ id: 'ml1', material: 'Porcelain tile', quantity: 3, unit_price: 50 }],
  };

  it('logs a pending COGS credit (qty x unit cost) and emails every finance user', async () => {
    const { env, fn } = await setup('processReturn', { user: staff.poOrderer(), users: [staff.finance(), staff.finance({ id: 'u-fin2', email: 'finance2@example.test' }), staff.rep()], data });
    const res = await fn.call({ material_order_id: 'po1', material_line_item_id: 'ml1', material_name: 'Porcelain tile', sku: 'SKU-9', quantity_returned: '2', unit_cost: '49.99', reason: 'Damaged' });
    expect(res.json).toMatchObject({ success: true, cogs_credit_amount: 99.98 });
    expect(env.records('MaterialReturn')[0]).toMatchObject({
      material_order_id: 'po1', order_number: 'PO-100', customer_name: 'Test Customer', material_line_item_id: 'ml1',
      quantity_returned: 2, unit_cost: 49.99, cogs_credit_amount: 99.98, reason: 'Damaged', status: 'Pending', initiated_by: 'po@example.test',
    });
    const mails = env.emails();
    expect(mails.map((m) => m.to[0]).sort()).toEqual(['finance2@example.test', 'finance@example.test']);
    expect(mails[0].subject).toBe('Material Return — COGS Credit Pending: PO-100');
    expect(mails[0].body).toContain('<strong>$99.98</strong>');
    expect(mails[0].body).toContain('(SKU: SKU-9)');
  });

  it('defaults: no unit cost gives a $0 credit and reason "Other"', async () => {
    const { env, fn } = await setup('processReturn', { user: staff.finance(), data });
    const res = await fn.call({ material_order_id: 'po1', material_name: 'Grout', quantity_returned: 1 });
    expect(res.json.cogs_credit_amount).toBe(0);
    expect(env.records('MaterialReturn')[0]).toMatchObject({ reason: 'Other', sku: '', unit_cost: 0 });
  });

  it('refuses reps (403), anonymous callers and missing fields (400)', async () => {
    const { env, fn } = await setup('processReturn', { user: staff.rep(), data });
    expect((await fn.call({ material_order_id: 'po1', material_name: 'x', quantity_returned: 1 })).status).toBe(403);
    expect((await fn.call({}, { anonymous: true })).status).toBeGreaterThanOrEqual(400);
    env.addUser(staff.admin());
    expect((await fn.call({ material_order_id: 'po1', material_name: 'x' }, { user: staff.admin() })).status).toBe(400);
    expect(env.records('MaterialReturn')).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG M38: returning 5 of 3 ordered units is refused (no $250 credit)', async () => {
    const { env, fn } = await setup('processReturn', { user: staff.poOrderer(), data });
    const res = await fn.call({ material_order_id: 'po1', material_line_item_id: 'ml1', material_name: 'Porcelain tile', quantity_returned: 5, unit_cost: 50 });
    expect(res.status).toBe(400);
    expect(env.records('MaterialReturn')).toEqual([]);
  });
});
