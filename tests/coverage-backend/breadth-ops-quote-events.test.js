// Breadth coverage: quote creation and quote / line-item event handlers.
//
// Functions covered:
//   createQuoteFromLead, onServiceLineItemChange, logQuoteActivity, reconcileAfsMissingSku
//
// Finding IDs: D39 (AFS SKU reconciliation writes SKUs onto a sold, locked job),
//   S10 (createQuoteFromLead has no caller check), NEW-OPS-4 (createQuoteFromLead
//   writes a blank site-visit date to the QuoteReport when the date comes with the
//   request).
//
// Plain English: creating a quote from a lead must give each quote its own
// number (TC-<booking>, then -2, -3 …), copy the lead's contact and access
// details, create the customer once, and not create a second quote when an
// automation fires twice. The line-item handler writes an audit row for real
// edits and routes custom-item approvals to approvers / the rep. The activity
// logger records status changes. The SKU reconciler fills missing SKUs on the
// parent job from the AFS add-on that sold them.
import { describe, expect, it } from 'vitest';
import { pricedScopeChanged } from '../../base44/shared/contractLock.ts';
import { daysAgo, setup, staff, useHarness } from './_helpers.js';

useHarness();

describe('createQuoteFromLead', () => {
  const lead = (o = {}) => ({
    id: 'L1', booking_id: 'B-900', lead_number: 'LN-900', customer_name: 'Test Customer', email: 'cust@example.test', phone: '555-0100',
    address: '1 Test St', city: 'Testville', postal_code: 'A1A 1A1', lockbox_code: '1234', buzz_code: '55', region: 'Ontario',
    store_number: '7001', renovation_type: '3PC Bathroom', assigned_to_email: 'rep@example.test', assigned_to_name: 'Test Rep', ...o,
  });

  it('first quote: TC-<booking id>, contact + access details copied, customer created and linked, lead flagged', async () => {
    const { env, fn } = await setup('createQuoteFromLead', {
      user: staff.rep(), data: { Lead: [lead()], StoreCatalog: [{ store_number: '7001', district: 'D-East' }] },
    });
    const res = await fn.call({ lead_id: 'L1', site_visit_date: '2026-12-01' });
    expect(res.json).toMatchObject({ success: true, quote_number: 'TC-B-900' });
    const quote = env.records('Quote')[0];
    expect(quote).toMatchObject({
      quote_number: 'TC-B-900', lead_id: 'L1', status: 'Pending', is_active: true, customer_name: 'Test Customer',
      customer_email: 'cust@example.test', lockbox_code: '1234', buzz_code: '55', district: 'D-East',
      sales_rep_email: 'rep@example.test', site_visit_date: '2026-12-01', notes: 'Created from lead #LN-900.',
    });
    // Created with the caller's client so the rep owns it (RLS).
    expect(quote.created_by).toBe('rep@example.test');
    const customer = env.records('Customer')[0];
    expect(customer).toMatchObject({ name: 'Test Customer', lead_id: 'L1', email: 'cust@example.test' });
    expect(quote.customer_id).toBe(customer.id);
    expect(env.records('Lead')[0]).toMatchObject({ customer_id: customer.id, quote_created_from_site_visit: true, site_visit_date: '2026-12-01' });
    expect(env.records('QuoteReport')[0]).toMatchObject({ quote_id: quote.id, lead_id: 'L1' });
  });

  it('a forced second quote for the same lead gets the next free suffix and reuses the customer; never reuses a sold quote', async () => {
    const { env, fn } = await setup('createQuoteFromLead', {
      user: staff.rep(),
      data: {
        Lead: [lead({ customer_id: 'c1', quote_created_from_site_visit: true })],
        Quote: [{ id: 'q-sold', lead_id: 'L1', quote_number: 'TC-B-900', status: 'Sold', created_date: daysAgo(30) }],
      },
    });
    const res = await fn.call({ lead_id: 'L1', force: true });
    expect(res.json.quote_number).toBe('TC-B-900-2');
    expect(env.records('Customer')).toEqual([]);
    expect(env.records('Quote').find((q) => q.id === 'q-sold')).toMatchObject({ status: 'Sold', quote_number: 'TC-B-900' });
    expect(env.writes('Quote').filter((w) => w.op !== 'create')).toEqual([]);
  });

  it('automation retry: a quote created moments ago for the same visit is returned, not duplicated', async () => {
    const { env, fn } = await setup('createQuoteFromLead', {
      user: staff.rep(),
      data: { Lead: [lead({ site_visit_date: '2026-12-01' })], Quote: [{ id: 'q-new', lead_id: 'L1', quote_number: 'TC-B-900', status: 'Pending', site_visit_date: '2026-12-01' }] },
    });
    const res = await fn.call({ event: { entity_id: 'L1' } });
    expect(res.json).toMatchObject({ skipped: true, quote_id: 'q-new' });
    expect(env.records('Quote')).toHaveLength(1);
  });

  it('lead already flagged and no force: returns the latest quote, creates nothing', async () => {
    const { env, fn } = await setup('createQuoteFromLead', {
      user: staff.rep(),
      data: { Lead: [lead({ quote_created_from_site_visit: true })], Quote: [{ id: 'q-old', lead_id: 'L1', quote_number: 'TC-B-900', created_date: daysAgo(5) }] },
    });
    const res = await fn.call({ lead_id: 'L1' });
    expect(res.json).toMatchObject({ skipped: true, quote_id: 'q-old', message: 'Quote already created for this lead' });
    expect(env.writes()).toEqual([]);
  });

  it('missing lead_id 400, unknown lead 404', async () => {
    const { fn } = await setup('createQuoteFromLead', { user: staff.rep() });
    expect((await fn.call({})).status).toBe(400);
    expect((await fn.call({ lead_id: 'nope' })).status).toBe(404);
  });

  // QuoteReport.create uses lead.site_visit_date instead of the date that came
  // with the request (createQuoteFromLead/entry.ts:231), so the Quote Builder's
  // report shows no site visit for quotes created from the New Quote dialog.
  // When fixed, change it.fails to it.
  it.fails('KNOWN BUG NEW-OPS-4: the requested site visit date is stored on the QuoteReport too', async () => {
    const { env, fn } = await setup('createQuoteFromLead', { user: staff.rep(), data: { Lead: [lead()] } });
    await fn.call({ lead_id: 'L1', site_visit_date: '2026-12-01' });
    expect(env.records('QuoteReport')[0].site_visit_date).toBe('2026-12-01');
  });

  // Anyone on the internet can create quotes + customer records (with lockbox codes
  // copied in) for any lead id. When fixed, change it.fails to it.
  it.fails('KNOWN BUG S10: an anonymous caller cannot create quotes for a lead', async () => {
    const { env, fn } = await setup('createQuoteFromLead', { data: { Lead: [lead()] } });
    const res = await fn.call({ lead_id: 'L1', force: true }, { anonymous: true });
    expect([401, 403]).toContain(res.status);
    expect(env.records('Quote')).toEqual([]);
  });
});

describe('onServiceLineItemChange', () => {
  const quote = { id: 'q1', quote_number: 'TC-1', customer_name: 'Test Customer', sales_rep_email: 'rep@example.test', sales_rep_name: 'Test Rep', renovation_type: 'Kitchen' };

  it('an update to tracked fields writes one services_updated audit row naming the changed fields and the actor', async () => {
    const { env, fn } = await setup('onServiceLineItemChange', { user: staff.admin(), data: { Quote: [quote] } });
    await fn.call({ event: { event_type: 'update', data: { quote_id: 'q1', line_item_name: 'Tile', unit_price: 12, quantity: 3, notes: 'x' }, old_data: { quote_id: 'q1', line_item_name: 'Tile', unit_price: 10, quantity: 3, notes: 'y' } } });
    expect(env.records('QuoteActivityLog')).toEqual([expect.objectContaining({
      quote_id: 'q1', action: 'services_updated', actor_email: 'admin@example.test', description: 'Service line "Tile" updated: Unit Price',
    })]);
  });

  it('create/delete events and untracked-field updates write no audit row', async () => {
    const { env, fn } = await setup('onServiceLineItemChange', { user: staff.admin(), data: { Quote: [quote] } });
    await fn.call({ event_type: 'create', data: { quote_id: 'q1', line_item_name: 'Tile' } });
    await fn.call({ event_type: 'delete', data: { quote_id: 'q1', line_item_name: 'Tile' } });
    await fn.call({ event_type: 'update', data: { quote_id: 'q1', notes: 'a' }, old_data: { quote_id: 'q1', notes: 'b' } });
    expect(env.writes()).toEqual([]);
  });

  it('a new Pending custom item notifies and emails every user in the rule\'s enabled roles', async () => {
    const { env, fn } = await setup('onServiceLineItemChange', {
      user: staff.rep(),
      users: [staff.admin(), staff.salesManager(), staff.finance()],
      data: { Quote: [quote], NotificationRule: [{ notification_key: 'custom_line_item_pending', enabled: true, enabled_roles: ['admin', 'sales_manager'] }] },
    });
    await fn.call({ event_type: 'create', data: { id: 's1', quote_id: 'q1', line_item_name: 'Custom niche', is_custom: true, approval_status: 'Pending' } });
    const notes = env.records('Notification');
    expect(notes.map((n) => n.user_email).sort()).toEqual(['admin@example.test', 'manager@example.test']);
    expect(notes.every((n) => n.type === 'pending_approval' && n.service_line_item_id === 's1')).toBe(true);
    expect(env.emails().map((e) => e.to[0]).sort()).toEqual(['admin@example.test', 'manager@example.test']);
    expect(env.emails()[0].subject).toBe('Custom Line Item Pending Approval – Quote #TC-1');
    expect(env.emails()[0].body).toContain('submitted by Test Rep');
  });

  it('a disabled rule notifies nobody', async () => {
    const { env, fn } = await setup('onServiceLineItemChange', {
      user: staff.rep(), users: [staff.admin()],
      data: { Quote: [quote], NotificationRule: [{ notification_key: 'custom_line_item_pending', enabled: false }] },
    });
    await fn.call({ event_type: 'create', data: { quote_id: 'q1', is_custom: true, approval_status: 'Pending' } });
    expect(env.emails()).toEqual([]);
    expect(env.records('Notification')).toEqual([]);
  });

  it('approval tells the rep with the approved unit price; rejection has no price line', async () => {
    const { env, fn } = await setup('onServiceLineItemChange', { user: staff.admin(), data: { Quote: [quote] } });
    await fn.call({ event_type: 'update', data: { quote_id: 'q1', line_item_name: 'Niche', is_custom: true, approval_status: 'Approved', approved_unit_price: 450 }, old_data: { quote_id: 'q1', line_item_name: 'Niche', approval_status: 'Pending' } });
    await fn.call({ event_type: 'update', data: { quote_id: 'q1', line_item_name: 'Niche', is_custom: true, approval_status: 'Rejected' }, old_data: { quote_id: 'q1', line_item_name: 'Niche', approval_status: 'Pending' } });
    const [approved, rejected] = env.emails();
    expect(approved.to).toEqual(['rep@example.test']);
    expect(approved.subject).toBe('Custom Line Item Approved – Quote #TC-1');
    expect(approved.body).toContain('$450.00');
    expect(rejected.subject).toBe('Custom Line Item Rejected – Quote #TC-1');
    expect(rejected.body).not.toContain('Approved Unit Price');
    expect(env.records('Notification').map((n) => n.type)).toEqual(['approved', 'rejected']);
  });

  it('an admin edit of a custom item (status unchanged) tells the rep; a self-edit by the rep does not', async () => {
    const ev = { event_type: 'update', data: { id: 's1', quote_id: 'q1', line_item_name: 'Niche', is_custom: true, approval_status: 'Approved', quantity: 2 }, old_data: { quote_id: 'q1', line_item_name: 'Niche', approval_status: 'Approved', quantity: 1 } };
    const a = await setup('onServiceLineItemChange', { user: staff.admin(), data: { Quote: [quote] } });
    await a.fn.call(ev);
    expect(a.env.records('Notification')).toEqual([expect.objectContaining({ user_email: 'rep@example.test', type: 'custom_item_updated', message: expect.stringContaining('(Quantity)') })]);

    const r = await setup('onServiceLineItemChange', { user: staff.rep(), data: { Quote: [quote] } });
    await r.fn.call(ev);
    expect(r.env.records('Notification')).toEqual([]);
  });

  it('a delete event for an approved custom item does not re-notify the rep', async () => {
    const { env, fn } = await setup('onServiceLineItemChange', { user: staff.admin(), data: { Quote: [quote] } });
    const res = await fn.call({ event_type: 'delete', data: { quote_id: 'q1', is_custom: true, approval_status: 'Approved' } });
    expect(res.json.skipped).toMatch(/delete event/);
    expect(env.emails()).toEqual([]);
  });
});

describe('logQuoteActivity', () => {
  it('quote created / status change / materials complete each write the right activity row', async () => {
    const { env, fn } = await setup('logQuoteActivity', { users: [staff.rep()] });
    await fn.call({ event: { entity_name: 'Quote', type: 'create' }, data: { id: 'q1', quote_number: 'TC-1', customer_name: 'Test Customer', created_by: 'rep@example.test' } }, { anonymous: true });
    await fn.call({ event: { entity_name: 'Quote', type: 'update' }, data: { id: 'q1', quote_number: 'TC-1', status: 'Sold', scheduling_notified: true, updated_by: 'service+abc@no-reply.base44.com' }, old_data: { status: 'Sent', scheduling_notified: false } }, { anonymous: true });
    const rows = env.records('QuoteActivityLog');
    expect(rows.map((r) => [r.action, r.actor_name])).toEqual([
      ['quote_created', 'Test Rep'], ['status_changed', 'System'], ['materials_complete', 'System'],
    ]);
    expect(rows[1]).toMatchObject({ old_value: 'Sent', new_value: 'Sold', description: 'Status changed from "Sent" to "Sold"' });
  });

  it('material lines log materials_updated; custom service items log their approval transitions but not a re-save', async () => {
    const { env, fn } = await setup('logQuoteActivity', { data: { Quote: [{ id: 'q1', quote_number: 'TC-1' }] } });
    await fn.call({ event: { entity_name: 'MaterialLineItem', type: 'create' }, data: { quote_id: 'q1', material: 'Grout' } }, { anonymous: true });
    await fn.call({ event: { entity_name: 'ServiceLineItem', type: 'update' }, data: { quote_id: 'q1', is_custom: true, line_item_name: 'Niche', approval_status: 'Approved' }, old_data: { approval_status: 'Pending' } }, { anonymous: true });
    await fn.call({ event: { entity_name: 'ServiceLineItem', type: 'create' }, data: { quote_id: 'q1', is_custom: true, line_item_name: 'Niche', approval_status: 'Approved' } }, { anonymous: true });
    expect(env.records('QuoteActivityLog').map((r) => [r.action, r.description, r.quote_number])).toEqual([
      ['materials_updated', 'Material "Grout" was added', 'TC-1'],
      ['custom_item_approved', 'Custom item "Niche" approved', 'TC-1'],
    ]);
  });
});

describe('reconcileAfsMissingSku', () => {
  const data = () => ({
    Quote: [
      { id: 'p1', quote_number: 'TC-P1', customer_name: 'Test Customer', status: 'Sold', contract_value_locked: true, documentation_status: 'flagged', documentation_notes: 'Documentation incomplete: material line item missing SKU.' },
      { id: 'a1', parent_quote_id: 'p1', renovation_type: 'AFS Add-on', quote_number: 'TC-P1-A1' },
    ],
    MaterialLineItem: [
      { id: 'm1', quote_id: 'p1', material: 'Porcelain Tile 12x24', sku: '', unit_price: 5, quantity: 40 },
      { id: 'm2', quote_id: 'p1', material: 'Grout', unit_price: 20, quantity: 2 },
      { id: 'arc1', quote_id: 'a1', source: 'AFS Archive', material: 'Porcelain Tile 12x24', sku: '1001-TILE' },
      { id: 'arc2', quote_id: 'a1', source: 'AFS Archive', material: 'Grout', sku: 'G-1' },
      { id: 'arc3', quote_id: 'a1', source: 'AFS Archive', material: 'grout', sku: 'G-2' },
    ],
  });

  it('only admin-type roles may run it', async () => {
    const { env, fn } = await setup('reconcileAfsMissingSku', { user: staff.rep(), data: data() });
    expect((await fn.call({ quote_id: 'p1' })).status).toBe(403);
    expect((await fn.call({ quote_id: 'p1' }, { anonymous: true })).status).toBeGreaterThanOrEqual(401);
    expect(env.writes()).toEqual([]);
  });

  it('dry run reports resolutions and ambiguous materials without writing', async () => {
    const { env, fn } = await setup('reconcileAfsMissingSku', { user: staff.admin(), data: data() });
    const res = await fn.call({ quote_id: 'p1', dry_run: true });
    expect(res.json).toMatchObject({ dry_run: true, parents_scanned: 1, resolved_count: 1 });
    expect(res.json.resolved[0]).toMatchObject({ id: 'm1', sku: '1001-TILE', via: 'material', reason: 'SKU 1001-TILE applied from AFS TC-P1-A1.' });
    // Two different AFS SKUs for "Grout": refuses to guess.
    expect(res.json.ambiguous).toEqual([expect.objectContaining({ material: 'Grout', skus: ['G-1', 'G-2'], quote_number: 'TC-P1' })]);
    expect(env.writes()).toEqual([]);
  });

  it('applies the SKU, writes an audit log row, and keeps the documentation flag while another line still lacks a SKU', async () => {
    const { env, fn } = await setup('reconcileAfsMissingSku', { user: staff.admin(), data: data() });
    await fn.call({ quote_id: 'p1' });
    expect(env.records('MaterialLineItem').find((m) => m.id === 'm1').sku).toBe('1001-TILE');
    expect(env.records('MaterialLineItem').find((m) => m.id === 'm2').sku).toBeUndefined();
    expect(env.records('MaterialLineItemLog')[0]).toMatchObject({ quote_id: 'p1', material_line_item_id: 'm1', action: 'updated' });
    expect(env.records('Quote').find((q) => q.id === 'p1').documentation_status).toBe('flagged');
  });

  it('clears the SKU reason from the documentation flag once every line has a SKU', async () => {
    const d = data();
    d.MaterialLineItem = d.MaterialLineItem.filter((m) => m.id !== 'arc3');
    const { env, fn } = await setup('reconcileAfsMissingSku', { user: staff.admin(), data: d });
    const res = await fn.call({ quote_id: 'p1' });
    expect(res.json.documentation_cleared).toEqual(['TC-P1']);
    expect(env.records('Quote').find((q) => q.id === 'p1')).toMatchObject({ documentation_status: 'complete', documentation_notes: '' });
  });

  it('requires quote_id or all: true', async () => {
    const { fn } = await setup('reconcileAfsMissingSku', { user: staff.admin() });
    expect((await fn.call({})).status).toBe(400);
  });

  // D39: the confirmed defect is that the SKU write lands on a sold job whose
  // contract lock includes SKUs in the priced scope. What the fix should be
  // (skip sold jobs, or re-baseline the lock) is not decided, so this pins the
  // current effect rather than asserting a specific fix.
  describe('CURRENT BEHAVIOUR — pending owner decision: may a background job change a sold job\'s locked scope? (D39)', () => {
    it('writes the SKU onto the sold, locked parent, which makes its locked priced scope differ from the lock baseline', async () => {
      const d = data();
      const before = d.MaterialLineItem.filter((m) => m.quote_id === 'p1');
      const { env, fn } = await setup('reconcileAfsMissingSku', { user: staff.admin(), data: d });
      await fn.call({ quote_id: 'p1' });
      const after = env.records('MaterialLineItem').filter((m) => m.quote_id === 'p1');
      expect(env.writes('MaterialLineItem').map((w) => w.role)).toEqual(['service']);
      expect(pricedScopeChanged({ material_lines: before }, [], after)).toBe(true);
    });
  });
});
