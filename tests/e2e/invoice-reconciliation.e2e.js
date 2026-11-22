import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Invoice Reconciliation (src/pages/InvoiceReconciliation.jsx).
 *
 * The PO total is never read off the order: it is summed from that order's
 * MaterialLineItems (unit_price × quantity). The status is then the comparison
 * between the invoice total and that summed PO total:
 *   no invoice  → 'pending'    (No Invoice)
 *   |diff| < 1c → 'matched'
 *   diff > 0    → 'over'       (Overbilled)
 *   diff < 0    → 'under'      (Underbilled)
 *
 * Fully mocked — no production record is read or written.
 */

const ADMIN = {
  id: 'ir-admin',
  email: 'admin@example.invalid',
  full_name: 'Recon Admin',
  role: 'admin',
  passcode_verified: true,
  region: 'Ontario',
  first_sign_in_date: '2026-01-01',
};

const mo = (id, extra = {}) => ({
  id,
  order_number: `PO-${id}`,
  vendor_name: 'Acme Supply',
  quote_number: `TC-${id}`,
  invoice_total: 0,
  created_date: '2026-10-01T01:00:00Z',
  ...extra,
});

const li = (id, orderId, extra = {}) => ({
  id,
  material_order_id: orderId,
  unit_price: 100,
  quantity: 1,
  created_date: '2026-10-01T01:00:00Z',
  ...extra,
});

async function open(page, orders, items) {
  const app = await mockApp(page, {
    user: ADMIN,
    db: { MaterialOrder: orders, MaterialLineItem: items },
  });
  await app.open('/invoice-reconciliation');
  return app;
}

const kpi = (page, index) => page.locator('p.text-xl').nth(index);
const rows = (page) => page.locator('tbody tr');
const search = (page) => page.getByPlaceholder('Search by order #, vendor, or quote...');

test.describe('invoice reconciliation — layout', () => {
  test('renders the heading, subtitle and the four buckets', async ({ page }) => {
    await open(page, [mo('o1')], [li('l1', 'o1')]);
    await expect(page.getByRole('heading', { name: 'Invoice Reconciliation' })).toBeVisible();
    await expect(page.getByText('Compare PO amounts against received invoices')).toBeVisible();
    await expect(page.getByText('Matched', { exact: true })).toBeVisible();
    await expect(page.getByText('Overbilled')).toBeVisible();
    await expect(page.getByText('Underbilled')).toBeVisible();
    await expect(page.getByText('No Invoice')).toBeVisible();
  });

  test('renders the table headers including the difference column', async ({ page }) => {
    await open(page, [mo('o1')], [li('l1', 'o1')]);
    for (const header of ['Order #', 'Vendor', 'Quote #', 'PO Total', 'Invoice Total', 'Difference', 'Status']) {
      await expect(page.getByRole('columnheader', { name: header })).toBeVisible();
    }
  });
});

test.describe('invoice reconciliation — PO total', () => {
  test('sums every line item of the order as the PO total', async ({ page }) => {
    await open(page, [mo('o1')], [
      li('l1', 'o1', { unit_price: 100, quantity: 2 }),
      li('l2', 'o1', { unit_price: 50, quantity: 1 }),
    ]);
    await expect(rows(page).first()).toContainText('250.00');
  });

  test('multiplies unit price by quantity', async ({ page }) => {
    await open(page, [mo('o1')], [li('l1', 'o1', { unit_price: 19.99, quantity: 3 })]);
    await expect(rows(page).first()).toContainText('59.97');
  });

  test('ignores line items that belong to another order', async ({ page }) => {
    await open(page, [mo('o1'), mo('o2')], [
      li('l1', 'o1', { unit_price: 100, quantity: 1 }),
      li('l2', 'o2', { unit_price: 999, quantity: 1 }),
    ]);
    await expect(rows(page).nth(0)).toContainText('100.00');
    await expect(rows(page).nth(0)).not.toContainText('999');
  });

  test('falls back to zero PO total when the order has no line items', async ({ page }) => {
    await open(page, [mo('o1')], []);
    await expect(rows(page).first()).toContainText('0.00');
  });
});

test.describe('invoice reconciliation — status', () => {
  test('marks an order Matched when the invoice equals the PO total', async ({ page }) => {
    await open(page, [mo('o1', { invoice_total: 200 })], [li('l1', 'o1', { unit_price: 100, quantity: 2 })]);
    await expect(rows(page).first()).toContainText('Matched');
    await expect(kpi(page, 0)).toHaveText('1');
  });

  test('marks an order Overbilled when the invoice is higher', async ({ page }) => {
    await open(page, [mo('o1', { invoice_total: 250 })], [li('l1', 'o1', { unit_price: 100, quantity: 2 })]);
    await expect(rows(page).first()).toContainText('Overbilled');
    await expect(kpi(page, 1)).toHaveText('1');
  });

  test('marks an order Underbilled when the invoice is lower', async ({ page }) => {
    await open(page, [mo('o1', { invoice_total: 150 })], [li('l1', 'o1', { unit_price: 100, quantity: 2 })]);
    await expect(rows(page).first()).toContainText('Underbilled');
    await expect(kpi(page, 2)).toHaveText('1');
  });

  test('marks an order with no invoice as No Invoice', async ({ page }) => {
    await open(page, [mo('o1', { invoice_total: 0 })], [li('l1', 'o1')]);
    await expect(rows(page).first()).toContainText('No Invoice');
    await expect(kpi(page, 3)).toHaveText('1');
  });

  test('treats a one-cent difference as matched', async ({ page }) => {
    await open(page, [mo('o1', { invoice_total: 100.005 })], [li('l1', 'o1', { unit_price: 100, quantity: 1 })]);
    await expect(rows(page).first()).toContainText('Matched');
  });

  test('splits a mixed set across all four buckets', async ({ page }) => {
    await open(page, [
      mo('o1', { invoice_total: 100 }),
      mo('o2', { invoice_total: 120 }),
      mo('o3', { invoice_total: 80 }),
      mo('o4', { invoice_total: 0 }),
    ], [li('l1', 'o1'), li('l2', 'o2'), li('l3', 'o3'), li('l4', 'o4')]);
    await expect(kpi(page, 0)).toHaveText('1');
    await expect(kpi(page, 1)).toHaveText('1');
    await expect(kpi(page, 2)).toHaveText('1');
    await expect(kpi(page, 3)).toHaveText('1');
  });
});

test.describe('invoice reconciliation — columns', () => {
  test('prefixes an overbilled difference with a plus sign', async ({ page }) => {
    await open(page, [mo('o1', { invoice_total: 150 })], [li('l1', 'o1', { unit_price: 100, quantity: 1 })]);
    await expect(rows(page).first()).toContainText('+50.00');
  });

  test('shows an underbilled difference as a negative amount', async ({ page }) => {
    await open(page, [mo('o1', { invoice_total: 50 })], [li('l1', 'o1', { unit_price: 100, quantity: 1 })]);
    await expect(rows(page).first()).toContainText('-50.00');
  });

  test('leaves the invoice total blank when none was recorded', async ({ page }) => {
    await open(page, [mo('o1', { invoice_total: 0 })], [li('l1', 'o1')]);
    await expect(rows(page).first()).toContainText('—');
  });

  test('prints the order, vendor and quote numbers', async ({ page }) => {
    await open(page, [mo('o1', { order_number: 'PO-77', vendor_name: 'Northline Tile', quote_number: 'TC-77' })], [li('l1', 'o1')]);
    const row = rows(page).first();
    await expect(row).toContainText('PO-77');
    await expect(row).toContainText('Northline Tile');
    await expect(row).toContainText('TC-77');
  });
});

test.describe('invoice reconciliation — filtering', () => {
  test('narrows the table by vendor name', async ({ page }) => {
    await open(page, [
      mo('o1', { vendor_name: 'Northline Tile' }),
      mo('o2', { vendor_name: 'Bright Plumbing' }),
    ], [li('l1', 'o1'), li('l2', 'o2')]);
    await search(page).fill('bright');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Bright Plumbing');
  });

  test('narrows the table by order number', async ({ page }) => {
    await open(page, [mo('o1', { order_number: 'PO-111' }), mo('o2', { order_number: 'PO-222' })], [li('l1', 'o1'), li('l2', 'o2')]);
    await search(page).fill('PO-222');
    await expect(rows(page)).toHaveCount(1);
  });

  test('narrows the table by quote number', async ({ page }) => {
    await open(page, [mo('o1', { quote_number: 'TC-111' }), mo('o2', { quote_number: 'TC-222' })], [li('l1', 'o1'), li('l2', 'o2')]);
    await search(page).fill('TC-222');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('TC-222');
  });

  test('keeps the bucket counts on the full set while filtering', async ({ page }) => {
    await open(page, [
      mo('o1', { vendor_name: 'Northline Tile', invoice_total: 100 }),
      mo('o2', { vendor_name: 'Bright Plumbing', invoice_total: 0 }),
    ], [li('l1', 'o1'), li('l2', 'o2')]);
    await search(page).fill('bright');
    await expect(rows(page)).toHaveCount(1);
    await expect(kpi(page, 0)).toHaveText('1');
    await expect(kpi(page, 3)).toHaveText('1');
  });

  test('filters the table to overbilled orders', async ({ page }) => {
    await open(page, [
      mo('o1', { invoice_total: 150 }),
      mo('o2', { invoice_total: 100 }),
    ], [li('l1', 'o1'), li('l2', 'o2')]);
    await page.getByRole('combobox').first().click();
    await page.getByRole('option', { name: 'Overbilled', exact: true }).click();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Overbilled');
  });

  test('shows the empty state when a filter matches nothing', async ({ page }) => {
    await open(page, [mo('o1', { invoice_total: 100 })], [li('l1', 'o1')]);
    await page.getByRole('combobox').first().click();
    await page.getByRole('option', { name: 'Underbilled', exact: true }).click();
    await expect(page.getByText('No orders found.')).toBeVisible();
  });

  test('shows the empty state with no orders at all', async ({ page }) => {
    await open(page, [], []);
    await expect(page.getByText('No orders found.')).toBeVisible();
    await expect(kpi(page, 0)).toHaveText('0');
  });
});