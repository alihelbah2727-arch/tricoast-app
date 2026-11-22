// AFS add-ons (change orders after the sale): createAfsAddon.
//
// Functions covered: createAfsAddon (with base44/shared/afsAlerts.ts,
//   poOrdererAlert.ts and afsMissingSkuReconcile.ts through it).
// Finding IDs: M6 (`taxRate || parent.tax_rate || 13`), M18 (contingency added
//   to the customer total), M12 (no rounding), M36 (AFS priced at raw cost),
//   D17/D25 (non-atomic delete-then-recreate), D39 (AFS SKU written onto a sold
//   job's materials).
//
// Plain English: an AFS add-on is a child quote that records what changed after
// signing — materials repriced, replaced, added or removed, and services added
// or removed. These tests check the credit and charge lines it writes, the
// total and tax, who may create or update one, that a sold add-on is locked,
// that custom lines from a rep wait for approval (and keep an approval already
// granted), and who gets alerted.
// Synthetic data only.
import { describe, expect, it } from 'vitest';
import { setup, staff, useHarness } from './_helpers.js';

useHarness();

const parent = (o = {}) => ({
  id: 'parent', quote_number: 'TC-8001', status: 'Sold', customer_name: 'Test Customer', customer_email: 'customer@example.test',
  sales_rep_email: 'rep@example.test', sales_rep_name: 'Test Rep', lead_id: 'L1', region: 'Ontario', tax_rate: 13,
  condo_charge_enabled: true, condo_charge: 120, contingency_enabled: true, contingency_amount: 999, ...o,
});

const payload = (o = {}) => ({
  quoteId: 'parent',
  mode: 'create',
  afsItems: [
    // repriced parent material: credit 100, charge 150 -> +50
    { origin: 'parent', material: 'Tile A', orig_material: 'Tile A', sku: 'A1', orig_sku: 'A1', retail: 100, price_per_unit_sold: 150, quantity: 1 },
    // added material: 2 x 40 -> +80
    { origin: 'added', material: 'Shelf', sku: 'S1', price_per_unit_sold: 40, quantity: 2 },
  ],
  removedItems: [{ material: 'Mirror', sku: 'M1', total_allowance: 120 }], // -120
  serviceAfsItems: [
    { origin: 'added', line_item_name: 'Extra outlet', price_per_unit_sold: 200, quantity: 1 }, // +200
    { origin: 'added', is_custom: true, line_item_name: 'Custom niche', description: 'tiled niche', price_per_unit_sold: 150, quantity: 2 }, // +300
  ],
  removedServiceItems: [{ line_item_name: 'Exhaust fan', total_price: 250 }], // -250
  ...o,
});

const base = (user, extra = {}) => setup('createAfsAddon', {
  user,
  users: [staff.poOrderer(), staff.pm(), staff.scheduling()],
  data: { Quote: [parent()], ...extra },
});

const addonOf = (env) => env.records('Quote').find((q) => q.renovation_type === 'AFS Add-on');

describe('createAfsAddon — create', () => {
  it('writes the credit/charge lines and the net total at the parent tax rate', async () => {
    const { env, fn } = await base(staff.rep());
    const res = await fn.call(payload());
    expect(res.json).toMatchObject({ success: true, action: 'created' });
    expect(res.json.total).toBeCloseTo(293.8, 6); // 260 + 13%

    const addon = addonOf(env);
    expect(addon).toMatchObject({
      parent_quote_id: 'parent', status: 'Pending', lead_id: 'L1', customer_name: 'Test Customer', sales_rep_email: 'rep@example.test',
      tax_rate: 13, service_total: 260, subtotal: 260, material_total: 0,
      condo_charge_enabled: true, condo_charge: 120, // condo carried over
      afs_pricing_visible: true, afs_contingency_enabled: false, afs_contingency_amount: 0,
    });
    expect(addon).not.toHaveProperty('contingency_amount'); // the parent's contingency is never inherited
    expect(addon.tax_amount).toBeCloseTo(33.8, 6);
    expect(addon.quote_number).toMatch(/^TC-\d{8}-\d{4}$/);

    const lines = env.records('ServiceLineItem').filter((l) => l.quote_id === addon.id);
    expect(lines.map((l) => [l.line_item_name, l.total_price]).sort()).toEqual([
      ['Added after signing — Shelf', 80],
      ['Added after signing — Tile A', 150],
      ['Added service — Extra outlet', 200],
      ['Custom niche', 300],
      ['Removed after signing — Mirror', -120],
      ['Removed after signing — Tile A', -100],
      ['Removed service — Exhaust fan', -250],
    ]);
    // A rep without the bypass flag: the custom line waits for admin approval.
    expect(lines.find((l) => l.line_item_name === 'Custom niche')).toMatchObject({ is_custom: true, approval_status: 'Pending', quantity: 2, unit_price: 150, approved_unit_price: 150 });
    expect(addon.notes.split('\n')).toEqual([
      'AFS Add-on:',
      'REMOVED Tile A (A1): Credit -$100.00',
      'ADDED Tile A (A1): Charge +$150.00',
      'ADDED Shelf (S1): $80.00',
      'REMOVED Mirror (M1): Credit -$120.00',
      'ADDED SERVICE Extra outlet: $200.00',
      'ADDED SERVICE Custom niche: $300.00',
      'REMOVED SERVICE Exhaust fan: Credit -$250.00',
    ]);
  });

  it('alerts PO orderers (email + bell) once on creation, and PM/scheduling via the AFS alert', async () => {
    const { env, fn } = await base(staff.rep());
    await fn.call(payload());
    const addon = addonOf(env);
    const mails = env.emails();
    expect(mails.map((m) => m.to[0])).toEqual(['po@example.test']);
    expect(mails[0].subject).toBe(`[AFS Add-on] Parent TC-8001 → Add-on ${addon.quote_number} — review for PO ordering`);
    const notes = env.records('Notification');
    expect(notes.filter((n) => n.type === 'po_message').map((n) => n.user_email)).toEqual(['po@example.test']);
    const afs = notes.filter((n) => n.type === 'afs_change');
    expect(afs.map((n) => n.user_email).sort()).toEqual(['pm@example.test', 'scheduling@example.test']);
    expect(afs[0]).toMatchObject({ afs_action: 'created', quote_id: 'parent', afs_addon_id: addon.id });
    expect(afs[0].message).toContain('· $293.80');
  });

  it('a manager bypasses custom-line approval; so does a rep with the bypass flag', async () => {
    const mgr = await base(staff.salesManager());
    await mgr.fn.call(payload());
    expect(mgr.env.records('ServiceLineItem').find((l) => l.is_custom).approval_status).toBe('Approved');

    const flagged = await base(staff.rep({ can_bypass_custom_approval: true }));
    await flagged.fn.call(payload());
    expect(flagged.env.records('ServiceLineItem').find((l) => l.is_custom).approval_status).toBe('Approved');
  });

  it('a replacement (SKU change, no AFS price) credits the original in full and charges $0', async () => {
    const { env, fn } = await base(staff.rep());
    const res = await fn.call(payload({
      afsItems: [{ origin: 'parent', material: 'Tile B', orig_material: 'Tile A', sku: 'B1', orig_sku: 'A1', retail: 0, total_allowance: 400, quantity: 1 }],
      removedItems: [], serviceAfsItems: [], removedServiceItems: [], taxRate: 5,
    }));
    expect(res.json.total).toBeCloseTo(-420, 6);
    const lines = env.records('ServiceLineItem');
    expect(lines.map((l) => [l.line_item_name, l.total_price, l.description.split(' || ')[0]])).toEqual([
      ['Removed after signing — Tile A', -400, 'Credit — Tile A (SKU: A1) · Allowance'],
      ['Added after signing — Tile B', 0, 'Charge — Tile B (SKU: B1) · Allowance'],
    ]);
    expect(addonOf(env).notes).toContain('  · SKU: "A1" → "B1"');
  });

  it('a detail-only change (quantity/description, no price) is a note, not a priced line', async () => {
    const { env, fn } = await base(staff.rep());
    const res = await fn.call(payload({
      afsItems: [{ origin: 'parent', material: 'Tile A', orig_material: 'Tile A', sku: 'A1', orig_sku: 'A1', retail: 100, quantity: 3, orig_quantity: 2, description: 'matte', orig_description: 'gloss' }],
      removedItems: [], serviceAfsItems: [], removedServiceItems: [],
      materialLines: [{ material: 'Tile A', sku: 'A1', quantity: 3, retail: 100 }],
    }));
    expect(res.json.total).toBe(0);
    expect(env.records('ServiceLineItem')).toEqual([]);
    expect(addonOf(env).notes.split('\n')).toEqual([
      'AFS Add-on:', 'Tile A (A1) — detail adjustment:', '  · Description: "gloss" → "matte"', '  · Quantity: 2 → 3',
    ]);
    // the configured material lines are archived on the add-on for round-tripping
    expect(env.records('MaterialLineItem')).toEqual([expect.objectContaining({ quote_id: addonOf(env).id, source: 'AFS Archive', material: 'Tile A', quantity: 3, qty_unit: 'Each' })]);
  });

  it('refuses an empty first save (400), unknown parents (404), "new" (400), other reps and operational roles (403)', async () => {
    const { env, fn } = await base(staff.rep());
    expect((await fn.call({ quoteId: 'parent', mode: 'create' })).status).toBe(400);
    expect((await fn.call({ quoteId: 'new' })).status).toBe(400);
    expect((await fn.call(payload({ quoteId: 'nope' }))).status).toBe(404);
    for (const u of [staff.rep2(), staff.subcontractor(), staff.scheduling({ id: 'u-sch2', email: 'sch2@example.test' })]) {
      env.addUser(u);
      expect((await fn.call(payload(), { user: u })).status).toBe(403);
    }
    expect((await fn.call(payload(), { anonymous: true })).status).toBeGreaterThanOrEqual(400);
    expect(env.writes()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG M6: an add-on on a tax-exempt (0%) parent is charged 0 tax, not 13%', async () => {
    const { env, fn } = await setup('createAfsAddon', { user: staff.admin(), data: { Quote: [parent({ tax_rate: 0 })] } });
    await fn.call(payload({ taxRate: 0, afsItems: [{ origin: 'added', material: 'Shelf', price_per_unit_sold: 1000, quantity: 1 }], removedItems: [], serviceAfsItems: [], removedServiceItems: [] }));
    expect(addonOf(env).tax_amount).toBe(0); // today: $130 on a $1,000 add-on
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG M12: add-on tax and total are stored rounded to cents', async () => {
    const { env, fn } = await setup('createAfsAddon', { user: staff.admin(), data: { Quote: [parent()] } });
    await fn.call(payload({ afsItems: [{ origin: 'added', material: 'Shelf', price_per_unit_sold: 33.33, quantity: 1 }], removedItems: [], serviceAfsItems: [], removedServiceItems: [] }));
    expect(addonOf(env).tax_amount).toBe(4.33); // today 4.3329
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: AFS contingency and pricing basis (rule 8, M18, M36)', () => {
    it('the internal AFS contingency is added to the customer subtotal, tax and total', async () => {
      const { env, fn } = await base(staff.admin());
      await fn.call(payload({ afsItems: [{ origin: 'added', material: 'Shelf', price_per_unit_sold: 1000, quantity: 1 }], removedItems: [], serviceAfsItems: [], removedServiceItems: [], contingencyEnabled: true, contingencyAmount: '250.555' }));
      expect(addonOf(env)).toMatchObject({ afs_contingency_enabled: true, afs_contingency_amount: 250.56, subtotal: 1250.56 });
    });

    it('a removed material is credited at its stored value with no 1.55 markup', async () => {
      const { env, fn } = await base(staff.admin());
      await fn.call(payload({ afsItems: [], removedItems: [{ material: 'Vanity', retail: 1000 }], serviceAfsItems: [], removedServiceItems: [], taxRate: 13 }));
      expect(addonOf(env).subtotal).toBe(-1000);
    });
  });
});

describe('createAfsAddon — update an existing add-on', () => {
  const existing = (o = {}) => ({ id: 'afs1', quote_number: 'TC-AFS-1', parent_quote_id: 'parent', renovation_type: 'AFS Add-on', status: 'Pending', total: 50, ...o });
  const oldLines = [
    { quote_id: 'afs1', line_item_name: 'Custom niche', description: 'tiled niche', total_price: 300, is_custom: true, approval_status: 'Approved', approved_by: 'admin@example.test', approved_at: '2026-11-10' },
    { quote_id: 'afs1', line_item_name: 'Old adjustment', total_price: 50 },
  ];

  it('replaces the old lines, keeps an approval already granted on an unchanged custom line, and sends no PO alert', async () => {
    const { env, fn } = await base(staff.rep(), { Quote: [parent(), existing()], ServiceLineItem: oldLines, MaterialLineItem: [{ quote_id: 'afs1', material: 'old archive', source: 'AFS Archive' }] });
    const res = await fn.call(payload({ mode: 'update', afsItems: [], removedItems: [], removedServiceItems: [], serviceAfsItems: [payload().serviceAfsItems[1]] }));
    expect(res.json).toMatchObject({ action: 'updated', addonId: 'afs1' });
    const lines = env.records('ServiceLineItem');
    expect(lines).toEqual([expect.objectContaining({ quote_id: 'afs1', line_item_name: 'Custom niche', approval_status: 'Approved', approved_by: 'admin@example.test' })]);
    expect(env.records('MaterialLineItem')).toEqual([]);
    expect(env.records('Quote').find((q) => q.id === 'afs1')).toMatchObject({ subtotal: 300, tax_rate: 13 });
    expect(env.emails()).toEqual([]);
    expect(env.records('Notification').every((n) => n.afs_action === 'updated')).toBe(true);
  });

  it('a changed custom amount goes back to Pending approval', async () => {
    const { env, fn } = await base(staff.rep(), { Quote: [parent(), existing()], ServiceLineItem: oldLines });
    await fn.call(payload({ mode: 'update', afsItems: [], removedItems: [], removedServiceItems: [], serviceAfsItems: [{ ...payload().serviceAfsItems[1], price_per_unit_sold: 175 }] }));
    expect(env.records('ServiceLineItem')[0]).toMatchObject({ total_price: 350, approval_status: 'Pending' });
  });

  it('clearing every adjustment zeroes the add-on and tells the field teams it was pulled', async () => {
    const { env, fn } = await base(staff.rep(), { Quote: [parent(), existing()], ServiceLineItem: oldLines });
    const res = await fn.call({ quoteId: 'parent', mode: 'update', addonId: 'afs1' });
    expect(res.json).toEqual({ success: true, action: 'cleared', addonId: 'afs1', total: 0 });
    expect(env.records('ServiceLineItem')).toEqual([]);
    expect(env.records('Quote').find((q) => q.id === 'afs1')).toMatchObject({ total: 0, subtotal: 0, notes: 'AFS Add-on cleared — no adjustments remaining.' });
    expect(env.records('Notification').map((n) => n.afs_action)).toEqual(['cancelled', 'cancelled']);
  });

  it('a Sold add-on is locked (423) for everyone except admins', async () => {
    const sold = await base(staff.salesManager(), { Quote: [parent(), existing({ status: 'Sold' })], ServiceLineItem: oldLines });
    const res = await sold.fn.call(payload({ mode: 'update', addonId: 'afs1' }));
    expect(res.status).toBe(423);
    expect(sold.env.writes()).toEqual([]);

    const admin = await base(staff.admin(), { Quote: [parent(), existing({ status: 'Sold' })], ServiceLineItem: oldLines });
    expect((await admin.fn.call(payload({ mode: 'update', addonId: 'afs1' }))).json.action).toBe('updated');
  });

  it('an add-on id belonging to another job is treated as not found and nothing is touched', async () => {
    const { env, fn } = await base(staff.rep(), {
      Quote: [parent(), { id: 'foreign', parent_quote_id: 'someone-else', renovation_type: 'AFS Add-on', status: 'Pending' }],
      ServiceLineItem: [{ quote_id: 'foreign', line_item_name: 'Their line', total_price: 10 }],
    });
    const res = await fn.call(payload({ mode: 'update', addonId: 'foreign' }));
    expect(res.status).toBe(404);
    expect(env.writes()).toEqual([]);
  });

  describe('CURRENT BEHAVIOUR — D39: the AFS SKU is written onto the sold parent job\'s material', () => {
    it('fills a missing SKU on the parent line, logs it and clears the documentation flag', async () => {
      const { env, fn } = await base(staff.rep(), {
        Quote: [parent({ documentation_status: 'flagged', documentation_notes: 'Documentation incomplete: material line item missing SKU.' })],
        MaterialLineItem: [{ id: 'pm1', quote_id: 'parent', material: 'Grout', sku: '' }],
      });
      await fn.call(payload({ afsItems: [], removedItems: [], serviceAfsItems: [], removedServiceItems: [], materialLines: [{ material: 'Grout', sku: 'GR-1' }] }));
      expect(env.records('MaterialLineItem').find((m) => m.id === 'pm1')).toMatchObject({ sku: 'GR-1', reason: expect.stringMatching(/^SKU GR-1 applied from AFS TC-/) });
      expect(env.records('MaterialLineItemLog')[0]).toMatchObject({ quote_id: 'parent', material_line_item_id: 'pm1', action: 'updated' });
      expect(env.records('Quote').find((q) => q.id === 'parent')).toMatchObject({ documentation_status: 'complete', documentation_notes: '' });
    });
  });
});
