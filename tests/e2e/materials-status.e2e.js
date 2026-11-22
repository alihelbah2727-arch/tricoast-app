import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Materials Status (src/pages/MaterialsStatus.jsx) — the scheduling view of
 * whether a sold job's materials are ready to order.
 *
 * A material line counts as complete only when it has a name, a SKU and a
 * price (unit price OR material allowance). Per sold quote the page then
 * counts incomplete vs total, and the four KPIs are:
 *   Incomplete materials — quotes with at least one material, not all complete
 *   Materials complete   — every material complete (and at least one exists)
 *   No materials added   — quotes with zero material lines
 *   PO orderers notified — quotes flagged materials_completion_notified
 * Admin and po_orderer see every sold quote; a rep sees only their own.
 *
 * Fully mocked — no production record is read or written.
 */

const ADMIN = {
  id: 'ms-admin',
  email: 'admin@example.invalid',
  full_name: 'Mat Admin',
  role: 'admin',
  passcode_verified: true,
  region: 'Ontario',
  first_sign_in_date: '2026-01-01',
};

const REP = { ...ADMIN, id: 'ms-rep', email: 'rep@example.invalid', full_name: 'Jordan Rep', role: 'user' };

const quote = (id, extra = {}) => ({
  id,
  quote_number: `TC-${id}`,
  customer_name: `Customer ${id}`,
  sales_rep_name: 'Jordan Rep',
  sales_rep_email: 'rep@example.invalid',
  status: 'Sold',
  quote_date: '2026-10-01',
  is_active: true,
  is_deleted: false,
  created_date: '2026-10-01T01:00:00Z',
  updated_date: '2026-10-01T01:00:00Z',
  ...extra,
});

const mat = (id, quoteId, extra = {}) => ({
  id,
  quote_id: quoteId,
  material: 'Vanity',
  sku: 'SKU-1',
  unit_price: 250,
  material_allowance: 0,
  source: 'Stock',
  created_date: '2026-10-01T01:00:00Z',
  updated_date: '2026-10-01T01:00:00Z',
  ...extra,
});

async function open(page, quotes, materials, user = ADMIN) {
  const app = await mockApp(page, {
    user,
    db: { Quote: quotes, MaterialLineItem: materials, QuoteSection: [], MaterialOrder: [] },
  });
  await app.open('/materials-status');
  return app;
}

const kpi = (page, index) => page.locator('p.text-2xl').nth(index);
const rows = (page) => page.locator('tbody tr');

test.describe('materials status — shell', () => {
  test('renders the heading and subtitle', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1')]);
    await expect(page.getByRole('heading', { name: 'Materials Status' })).toBeVisible();
    await expect(page.getByText('Sold quotes and their material completion status for scheduling')).toBeVisible();
  });

  test('renders both tabs with the status tab open', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1')]);
    await expect(page.getByRole('tab', { name: 'Materials Status' })).toBeVisible();
    await expect(page.getByRole('tab', { name: /ETA Changes/ })).toBeVisible();
    await expect(page.getByPlaceholder('Search by customer or quote #...')).toBeVisible();
  });

  test('renders the status table headers, including Sales Rep for an admin', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1')]);
    for (const header of ['Quote #', 'Customer', 'Sales Rep', 'Status', 'Materials', 'Missing Info', 'PO Notified', 'Date']) {
      await expect(page.getByRole('columnheader', { name: header })).toBeVisible();
    }
  });

  test('hides the Sales Rep column from a rep', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1')], REP);
    await expect(page.getByRole('columnheader', { name: 'Customer' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Sales Rep' })).toHaveCount(0);
  });
});

test.describe('materials status — completion rules', () => {
  test('counts a line with name, SKU and unit price as complete', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1')]);
    await expect(rows(page).first()).toContainText('All 1 complete');
    await expect(kpi(page, 1)).toHaveText('1');
  });

  test('accepts a material allowance in place of a unit price', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1', { unit_price: 0, material_allowance: 400 })]);
    await expect(rows(page).first()).toContainText('All 1 complete');
  });

  test('treats a missing SKU as incomplete', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1', { sku: '  ' })]);
    await expect(rows(page).first()).toContainText('1/1 incomplete');
    await expect(kpi(page, 0)).toHaveText('1');
  });

  test('treats a line with no price and no allowance as incomplete', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1', { unit_price: 0, material_allowance: 0 })]);
    await expect(rows(page).first()).toContainText('1/1 incomplete');
  });

  test('treats a blank material name as incomplete', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1', { material: ' ' })]);
    await expect(rows(page).first()).toContainText('1/1 incomplete');
  });

  test('counts a partly complete set by its incomplete lines', async ({ page }) => {
    await open(page, [quote('q1')], [
      mat('m1', 'q1'),
      mat('m2', 'q1', { sku: '' }),
      mat('m3', 'q1', { unit_price: 0 }),
    ]);
    await expect(rows(page).first()).toContainText('2/3 incomplete');
    await expect(kpi(page, 0)).toHaveText('1');
    await expect(kpi(page, 1)).toHaveText('0');
  });
});

test.describe('materials status — KPIs', () => {
  test('counts a quote with no materials as No materials added, not as complete', async ({ page }) => {
    await open(page, [quote('q1')], []);
    await expect(rows(page).first()).toContainText('None added');
    await expect(kpi(page, 2)).toHaveText('1');
    await expect(kpi(page, 1)).toHaveText('0');
    await expect(kpi(page, 0)).toHaveText('0');
  });

  test('counts a notified quote in the PO orderers notified KPI', async ({ page }) => {
    await open(page, [quote('q1', { materials_completion_notified: true })], [mat('m1', 'q1')]);
    await expect(kpi(page, 3)).toHaveText('1');
    await expect(rows(page).first()).toContainText('Notified');
  });

  test('leaves the notified KPI at zero when no quote was notified', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1')]);
    await expect(kpi(page, 3)).toHaveText('0');
  });

  test('splits a mixed set across all four KPIs', async ({ page }) => {
    await open(page, [
      quote('q1'),
      quote('q2', { materials_completion_notified: true }),
      quote('q3'),
    ], [
      mat('m1', 'q1'),
      mat('m2', 'q2', { sku: '' }),
    ]);
    await expect(kpi(page, 0)).toHaveText('1');
    await expect(kpi(page, 1)).toHaveText('1');
    await expect(kpi(page, 2)).toHaveText('1');
    await expect(kpi(page, 3)).toHaveText('1');
  });

  test('keeps the KPIs on the filtered set when searching', async ({ page }) => {
    await open(page, [
      quote('q1', { customer_name: 'Alpha Client' }),
      quote('q2', { customer_name: 'Beta Client' }),
    ], [mat('m1', 'q1'), mat('m2', 'q2')]);
    await page.getByPlaceholder('Search by customer or quote #...').fill('Alpha');
    await expect(kpi(page, 1)).toHaveText('1');
    await expect(rows(page)).toHaveCount(1);
  });
});

test.describe('materials status — rows and detail', () => {
  test('prints the quote number, customer, status and quote date', async ({ page }) => {
    await open(page, [quote('q1', { quote_number: 'TC-700', customer_name: 'Dana Client', quote_date: '2026-10-01' })], [mat('m1', 'q1')]);
    const row = rows(page).first();
    await expect(row).toContainText('TC-700');
    await expect(row).toContainText('Dana Client');
    await expect(row).toContainText('Sold');
    await expect(row).toContainText('Oct 1, 2026');
  });

  test('shows Complete in the missing-info column for a complete set', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1')]);
    await expect(rows(page).first().getByText('Complete')).toBeVisible();
  });

  test('expands a quote to name the missing fields', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1', { sku: '', unit_price: 0 })]);
    await page.getByRole('button', { name: /Incomplete/ }).first().click();
    await expect(page.getByText('Materials with missing info:')).toBeVisible();
    await expect(page.getByText(/missing SKU, unit price/)).toBeVisible();
  });

  test('names an unnamed material as (unnamed) in the detail', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1', { material: '' })]);
    await page.getByRole('button', { name: /Incomplete/ }).first().click();
    await expect(page.getByText('(unnamed)')).toBeVisible();
  });

  test('opens the quote from its row', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1')]);
    await page.getByRole('button', { name: 'Open' }).first().click();
    await expect(page).toHaveURL(/\/quote\/q1/);
  });
});

test.describe('materials status — scope and filters', () => {
  test('shows only sold quotes', async ({ page }) => {
    await open(page, [
      quote('q1'),
      quote('q2', { status: 'Sent', customer_name: 'Sent Client' }),
      quote('q3', { status: 'New', customer_name: 'New Client' }),
    ], [mat('m1', 'q1')]);
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByText('Sent Client')).toHaveCount(0);
  });

  test('includes a job that is sold and paid in full', async ({ page }) => {
    await open(page, [quote('q1', { status: 'Sold Paid in Full' })], [mat('m1', 'q1')]);
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Sold Paid in Full');
  });

  test('limits a rep to their own sold quotes', async ({ page }) => {
    await open(page, [
      quote('q1', { sales_rep_email: 'rep@example.invalid' }),
      quote('q2', { sales_rep_email: 'other@example.invalid', customer_name: 'Other Client' }),
    ], [mat('m1', 'q1'), mat('m2', 'q2')], REP);
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByText('Other Client')).toHaveCount(0);
  });

  test('finds a quote by customer name', async ({ page }) => {
    await open(page, [
      quote('q1', { customer_name: 'Alpha Client' }),
      quote('q2', { customer_name: 'Beta Client' }),
    ], [mat('m1', 'q1'), mat('m2', 'q2')]);
    await page.getByPlaceholder('Search by customer or quote #...').fill('Beta');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Beta Client');
  });

  test('finds a quote by its number', async ({ page }) => {
    await open(page, [
      quote('q1', { quote_number: 'TC-111' }),
      quote('q2', { quote_number: 'TC-222' }),
    ], [mat('m1', 'q1'), mat('m2', 'q2')]);
    await page.getByPlaceholder('Search by customer or quote #...').fill('TC-222');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('TC-222');
  });

  test('offers the rep filter to an admin and narrows by rep', async ({ page }) => {
    await open(page, [
      quote('q1', { sales_rep_name: 'Jordan Rep' }),
      quote('q2', { sales_rep_name: 'Casey Manager', customer_name: 'Casey Client' }),
    ], [mat('m1', 'q1'), mat('m2', 'q2')]);
    await page.getByRole('combobox').first().click();
    await page.getByRole('option', { name: 'Casey Manager', exact: true }).click();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Casey Client');
  });

  test('hides the rep filter from a rep', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1')], REP);
    await expect(page.getByRole('combobox')).toHaveCount(0);
  });

  test('shows the empty state when no sold quote matches', async ({ page }) => {
    await open(page, [], []);
    await expect(page.getByText('No sold quotes found')).toBeVisible();
  });
});

test.describe('materials status — ETA changes tab', () => {
  test('shows the empty state with no recorded ETA change', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1')]);
    await page.getByRole('tab', { name: /ETA Changes/ }).click();
    await expect(page.getByText('No ETA changes recorded yet')).toBeVisible();
  });

  test('lists a changed ETA with its reason, quote and customer', async ({ page }) => {
    await open(page, [quote('q1', { quote_number: 'TC-900', customer_name: 'Dana Client' })], [
      mat('m1', 'q1', { material: 'Shower Door', source: 'Online', eta: '2026-11-20', eta_change_reason: 'Supplier backorder' }),
    ]);
    await page.getByRole('tab', { name: /ETA Changes/ }).click();
    const row = page.locator('tbody tr').first();
    await expect(row).toContainText('Shower Door');
    await expect(row).toContainText('Supplier backorder');
    await expect(row).toContainText('TC-900');
    await expect(row).toContainText('Dana Client');
  });

  test('ignores a material with no recorded reason for the change', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1', { eta: '2026-11-20', eta_change_reason: '' })]);
    await page.getByRole('tab', { name: /ETA Changes/ }).click();
    await expect(page.getByText('No ETA changes recorded yet')).toBeVisible();
  });

  test('badges the tab with the number of changed ETAs', async ({ page }) => {
    await open(page, [quote('q1')], [
      mat('m1', 'q1', { eta: '2026-11-20', eta_change_reason: 'Backorder' }),
      mat('m2', 'q1', { eta: '2026-11-25', eta_change_reason: 'Warehouse delay' }),
    ]);
    await expect(page.getByRole('tab', { name: /ETA Changes/ })).toContainText('2');
  });

  test('opens the linked quote from an ETA row', async ({ page }) => {
    await open(page, [quote('q1')], [mat('m1', 'q1', { eta: '2026-11-20', eta_change_reason: 'Backorder' })]);
    await page.getByRole('tab', { name: /ETA Changes/ }).click();
    await page.getByRole('button', { name: 'Open' }).first().click();
    await expect(page).toHaveURL(/\/quote\/q1/);
  });
});