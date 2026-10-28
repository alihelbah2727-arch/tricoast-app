import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Material orders (Batch 5) — list/search/empty, PO edit save + validation,
 * ETA-change reason flow, and the Merge-POs dialog (customer lock + invoke).
 *
 * Fully mocked against the real build. No production record is read or written.
 *
 * What is deliberately NOT covered here:
 *  - Create PO (MaterialOrderCreate) — the "Create PO" button is wall-clock
 *    gated to business hours (`disabled={saving || !isBusinessHours || isWeekend}`,
 *    line 613), so a CI run outside 8–17 browser-local time would see it disabled
 *    and the save/validation flows are unreachable. Excluded to avoid flakiness.
 *  - PO send (sendPOEmail) — covered conceptually by traffic-resilience; the
 *    undo-window plumbing is already exercised there.
 *
 * Notes on the harness:
 *  - MaterialOrder / Vendor / QuoteComment / POAuditLog are not pre-mapped in
 *    mockApp's db, so they are supplied via `fixtures.db`.
 *  - `base44.functions.invoke` resolves to the HTTP body (the SDK response
 *    interceptor returns `response.data`), and the MergePOsDialog reads
 *    `res.data.childCount`; the harness's mergePurchaseOrders handler returns
 *    `{ data: { childCount, mergedPONumber, mergedPOId } }` accordingly.
 */

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const P = 'pppppppppppppppppppppppp';

// ---- Sold quote + material fixtures (MaterialOrders list) -----------------

const soldQuote = (id, name, quoteNumber, extra = {}) => ({
  id,
  customer_name: name,
  customer_email: name.toLowerCase() + '@example.invalid',
  customer_phone: '4165550100',
  customer_address: '123 Main St',
  quote_number: quoteNumber,
  renovation_type: '3PC Bathroom',
  status: 'Sold',
  is_active: true,
  region: 'Ontario',
  sales_rep_name: 'Fixture Rep',
  sales_rep_email: 'rep@example.invalid',
  store_number: '7001',
  store_name: 'Fixture Store',
  district: 'GTA',
  lead_id: 'eeeeeeeeeeeeeeeeeeeeeeee',
  quote_date: '2026-10-23',
  created_date: '2026-10-23T01:00:00Z',
  updated_date: '2026-10-23T01:00:00Z',
  ...extra,
});

const matItem = (id, quoteId, total, extra = {}) => ({
  id,
  quote_id: quoteId,
  material: 'Tub rough-in',
  sku: 'SKU1',
  quantity: 1,
  unit_price: total,
  material_allowance: total,
  total_allowance: total,
  source: 'Stock',
  ...extra,
});

const listFixtures = (quotes = [], mats = [], reports = []) => ({
  quotes,
  materialLineItems: mats,
  quoteReports: reports,
  stores: [],
  db: { MaterialOrder: [], Vendor: [], QuoteComment: [] },
});

// ---- PO + PO-material fixtures (MaterialOrderEdit) ------------------------

const po = (id, extra = {}) => ({
  id,
  order_number: 'PO-2001',
  customer_name: 'Alice',
  customer_email: 'alice@example.invalid',
  customer_phone: '4165550100',
  customer_address: '123 Main St',
  brand: 'TriCoast',
  status: 'Incomplete',
  po_status: 'Pending',
  order_date: '2026-10-23',
  total_amount: 500,
  created_date: '2026-10-23T01:00:00Z',
  updated_date: '2026-10-23T01:00:00Z',
  ...extra,
});

const poMat = (id, poId, extra = {}) => ({
  id,
  material_order_id: poId,
  material: 'Vanity',
  sku: 'V1',
  quantity: 1,
  unit_price: 500,
  material_allowance: 500,
  total_allowance: 500,
  material_type: 'Finished',
  source: 'Stock',
  ...extra,
});

const editFixtures = (materials, poExtra = {}) => ({
  quotes: [],
  leads: [],
  stores: [],
  materialLineItems: materials,
  db: {
    MaterialOrder: [po(P, poExtra)],
    Vendor: [],
    QuoteComment: [],
    POAuditLog: [],
  },
});

// ---- Merge-PO fixtures (PurchasingDashboard) ------------------------------

const mo = (id, num, customer, total, extra = {}) => ({
  id,
  order_number: num,
  customer_name: customer,
  total_amount: total,
  status: 'Incomplete',
  created_date: '2026-10-23T01:00:00Z',
  ...extra,
});

const mergeFixtures = (orders) => ({
  quotes: [],
  materialLineItems: [],
  quoteReports: [],
  stores: [],
  db: { MaterialOrder: orders, Vendor: [], QuoteComment: [] },
});

const editReady = (page) => expect(page.getByRole('heading', { name: 'Edit Purchase Order' })).toBeVisible();

// ===========================================================================
// MaterialOrders list (/material-orders)
// ===========================================================================

test.describe('Material Orders list', () => {
  const twoJobFixtures = listFixtures(
    [soldQuote(A, 'Alice', 'TC-1001'), soldQuote(B, 'Bob', 'TC-1002')],
    [matItem('m1', A, 500), matItem('m2', B, 300)],
    [
      { id: 'qr1', quote_id: A, payment_1_verified: true, payment_1_amount: 500 },
      { id: 'qr2', quote_id: B, payment_1_verified: true, payment_1_amount: 300 },
    ],
  );

  test('renders a sold job card with customer, quote number, and total', async ({ page }) => {
    const f = await mockApp(page, twoJobFixtures);
    await f.open('/material-orders');

    await expect(page.getByText('Alice')).toBeVisible();
    await expect(page.getByText('TC-1001')).toBeVisible();
    // QuoteMaterialCard renders the allowance as `${totalAllowance.toFixed(2)}`.
    await expect(page.getByText('$500.00')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('search narrows the list by customer name (client-side)', async ({ page }) => {
    const f = await mockApp(page, twoJobFixtures);
    await f.open('/material-orders');

    const search = page.getByPlaceholder('Search by quote, customer, store, or rep...');
    await search.fill('Alice');

    await expect(page.getByText('Alice')).toBeVisible();
    await expect(page.getByText('Bob')).not.toBeVisible();

    await search.fill('');
    await expect(page.getByText('Bob')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('shows the empty state when there are no sold jobs with materials', async ({ page }) => {
    const f = await mockApp(page, listFixtures());
    await f.open('/material-orders');

    await expect(page.getByText('No material orders found')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

// ===========================================================================
// MaterialOrderEdit (/material-order-edit/:id) — save, validation, ETA
// ===========================================================================

test.describe('Material Order Edit — save & validation', () => {
  test('Save Changes persists the PO via a MaterialOrder PUT', async ({ page }) => {
    const f = await mockApp(page, editFixtures([poMat('m1', P)]));
    await f.open('/material-order-edit/' + P);
    await editReady(page);

    await page.getByRole('button', { name: 'Save Changes' }).click();

    const put = await expect.poll(
      () => f.writes.find((w) => w.entity === 'MaterialOrder' && w.method === 'PUT'),
    ).toBeTruthy();
    expect(put.body.customer_name).toBe('Alice');
    expect(put.body.total_amount).toBe(500);
    expect(f.errors).toEqual([]);
  });

  test('Save is blocked when the customer name is cleared (validation banner, no PUT)', async ({ page }) => {
    const f = await mockApp(page, editFixtures([poMat('m1', P)]));
    await f.open('/material-order-edit/' + P);
    await editReady(page);

    await page.getByPlaceholder('Customer name').fill('');
    await page.getByRole('button', { name: 'Save Changes' }).click();

    await expect(page.getByText('Customer name is required')).toBeVisible();
    const puts = f.writes.filter((w) => w.entity === 'MaterialOrder' && w.method === 'PUT');
    expect(puts).toHaveLength(0);
    expect(f.errors).toEqual([]);
  });

  test('changing an Online material ETA opens the reason dialog and writes the line item', async ({ page }) => {
    const f = await mockApp(
      page,
      editFixtures([poMat('m1', P, { source: 'Online', eta: '2026-11-01' })]),
    );
    await f.open('/material-order-edit/' + P);
    await editReady(page);

    // The ETA date input lives on the Materials tab and only renders for Online items.
    await page.getByRole('tab', { name: 'Materials' }).click();
    const etaInput = page.locator('input[type="date"][value="2026-11-01"]');
    await etaInput.fill('2026-11-15');

    // Reason dialog opens.
    await expect(page.getByRole('heading', { name: /ETA Date Change/ })).toBeVisible();
    await page.getByText('Select a reason...').click();
    await page.getByRole('option', { name: 'Delayed by Home Depot' }).click();
    await page.getByRole('button', { name: 'Confirm Change' }).click();

    const put = await expect.poll(
      () => f.writes.find((w) => w.entity === 'MaterialLineItem' && w.method === 'PUT' && w.body?.eta === '2026-11-15'),
    ).toBeTruthy();
    expect(put.body.eta_change_reason).toContain('Delayed by Home Depot');
    expect(f.errors).toEqual([]);
  });
});

// ===========================================================================
// MergePOsDialog (/purchasing)
// ===========================================================================

test.describe('Merge POs dialog', () => {
  const threePOs = mergeFixtures([
    mo('po1', 'PO-1001', 'Alice', 100),
    mo('po2', 'PO-1002', 'Alice', 200),
    mo('po3', 'PO-1003', 'Bob', 150),
  ]);

  const checkboxIn = (page, orderNumber) =>
    page.locator('label').filter({ hasText: orderNumber }).locator('button[role="checkbox"]');
  const dialogMergeBtn = (page) => page.getByRole('dialog').getByRole('button', { name: /^Merge/ });

  test('Merge is disabled until 2 same-customer POs are selected; combined total updates', async ({ page }) => {
    const f = await mockApp(page, threePOs);
    await f.open('/purchasing');

    await page.getByRole('button', { name: 'Merge POs' }).click();
    await expect(page.getByRole('heading', { name: 'Merge Purchase Orders' })).toBeVisible();

    await expect(dialogMergeBtn(page)).toBeDisabled();

    await checkboxIn(page, 'PO-1001').click();
    await expect(dialogMergeBtn(page)).toBeDisabled(); // still only 1 selected

    await checkboxIn(page, 'PO-1002').click();
    await expect(dialogMergeBtn(page)).toBeEnabled();
    // formatCurrency strips the leading $, so the combined total reads "300.00".
    await expect(page.getByRole('dialog').getByText('300.00')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('selecting a PO locks to its customer (mismatched disabled); merge invokes mergePurchaseOrders', async ({ page }) => {
    const f = await mockApp(page, threePOs);
    await f.open('/purchasing');

    await page.getByRole('button', { name: 'Merge POs' }).click();
    await expect(page.getByRole('heading', { name: 'Merge Purchase Orders' })).toBeVisible();

    // Select the first Alice PO — this locks the dialog to the "alice" customer.
    await checkboxIn(page, 'PO-1001').click();
    // The Bob PO is now disabled (different customer).
    await expect(checkboxIn(page, 'PO-1003')).toBeDisabled();

    await checkboxIn(page, 'PO-1002').click();
    await dialogMergeBtn(page).click();

    const invoke = await expect.poll(
      () => f.writes.find((w) => w.fn === 'mergePurchaseOrders'),
    ).toBeTruthy();
    expect(invoke.body.poIds).toEqual(expect.arrayContaining(['po1', 'po2']));
    expect(invoke.body.poIds).toHaveLength(2);
    expect(f.errors).toEqual([]);
  });
});