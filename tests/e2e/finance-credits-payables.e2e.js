import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Finance — credits applied to sold add-on contracts, and the subcontractor
 * payables view (summary maths, filters, row detail).
 *
 * Source of truth:
 *  - CreditsAppliedReport.useCreditsApplied reads sold + sold-PIF quotes, keeps
 *    only ACTIVE (is_active !== false) quotes that carry a parent_quote_id, then
 *    sums |amount| of every service whose line_item_name starts with
 *    "CREDIT — " and every material whose `material` starts with "CREDIT — "
 *    (unit_price × quantity). One row per add-on, sorted by total descending.
 *    A one-item add-on reads "1 credit item" (singular). The card renders
 *    nothing at all when no add-on has credits.
 *  - SubcontractorPaymentsView reads getSubcontractorPayables → { rows } and
 *    derives Total Owed / Total Paid / Pending from the FILTERED rows, so a
 *    filter also moves the summary. Rows print formatCurrency (no "$",
 *    en-CA grouping), "{n} jobs" (singular "job"), and the Extras line only when
 *    totalExtras > 0.
 */

const TODAY = (() => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
})();

const adminUser = { id: 'cr-admin', email: 'admin@example.invalid', full_name: 'Credit Admin', role: 'admin', passcode_verified: true, region: 'Ontario', first_sign_in_date: '2026-01-01' };

const sold = (o) => ({ status: 'Sold', is_active: true, is_deleted: false, renovation_type: '3PC Bathroom', sold_date: TODAY, quote_date: TODAY, region: 'Ontario', total: 100, subtotal: 100, ...o });

const creditQuotes = [
  sold({ id: 'cp-parent', customer_name: 'Credit Parent', quote_number: 'F-2000' }),
  sold({ id: 'cp-one', customer_name: 'Credit Customer One', quote_number: 'F-2001', parent_quote_id: 'cp-parent', renovation_type: 'Credit Back' }),
  sold({ id: 'cp-two', customer_name: 'Credit Customer Two', quote_number: 'F-2002', parent_quote_id: 'cp-parent', renovation_type: 'Credit Back' }),
  sold({ id: 'cp-inactive', customer_name: 'Credit Inactive Co', quote_number: 'F-2003', parent_quote_id: 'cp-parent', is_active: false }),
  sold({ id: 'cp-standalone', customer_name: 'Credit Standalone', quote_number: 'F-2004' }),
];

const creditServices = [
  { id: 'cs1', quote_id: 'cp-one', line_item_name: 'CREDIT — Remove tub', total_price: -200 },
  { id: 'cs2', quote_id: 'cp-one', line_item_name: 'Tub install', total_price: 900 },
  { id: 'cs3', quote_id: 'cp-inactive', line_item_name: 'CREDIT — Inactive line', total_price: -300 },
  { id: 'cs4', quote_id: 'cp-standalone', line_item_name: 'CREDIT — Standalone line', total_price: -500 },
];

const creditMaterials = [
  { id: 'cm1', quote_id: 'cp-one', material: 'CREDIT — Tile credit', unit_price: 50, quantity: 2 },
  { id: 'cm2', quote_id: 'cp-one', material: 'Tile', unit_price: 400, quantity: 1 },
];

async function openContracts(page, overrides = {}) {
  const app = await mockApp(page, {
    user: adminUser,
    quotes: creditQuotes,
    serviceLineItems: creditServices,
    materialLineItems: creditMaterials,
    db: { Installer: [], VendorCredential: [], CommissionDeduction: [] },
    ...overrides,
  });
  await app.open('/finance');
  await page.getByRole('button', { name: /^Contracts/ }).click();
  await expect(page.getByRole('heading', { name: 'Contract Management' })).toBeVisible();
  return app;
}

test.describe('Credits applied — sold add-on contracts', () => {
  test('the card totals one add-on’s service and material credits', async ({ page }) => {
    await openContracts(page);
    await expect(page.getByText('Credits Applied')).toBeVisible();
    // 200 (service) + 50 × 2 (material) = 300
    await expect(page.getByText('$300.00', { exact: true })).toBeVisible();
  });

  test('a service credit contributes its absolute amount, never its sign', async ({ page }) => {
    await openContracts(page, {
      materialLineItems: [],
      serviceLineItems: [{ id: 'x', quote_id: 'cp-one', line_item_name: 'CREDIT — One', total_price: -125 }],
    });
    await expect(page.getByText('$125.00', { exact: true })).toBeVisible();
  });

  test('a material credit is priced at unit price times quantity', async ({ page }) => {
    await openContracts(page, {
      serviceLineItems: [],
      materialLineItems: [{ id: 'x', quote_id: 'cp-one', material: 'CREDIT — Tile', unit_price: 75, quantity: 4 }],
    });
    await expect(page.getByText('$300.00', { exact: true })).toBeVisible();
  });

  test('a credit line that is not prefixed CREDIT — is not counted', async ({ page }) => {
    await openContracts(page, {
      serviceLineItems: [{ id: 'x', quote_id: 'cp-one', line_item_name: 'Remove tub', total_price: -200 }],
      materialLineItems: [],
    });
    await expect(page.getByText('Credits Applied')).toHaveCount(0);
  });

  test('a service CREDIT — prefix is required verbatim (em dash and space)', async ({ page }) => {
    await openContracts(page, {
      serviceLineItems: [{ id: 'x', quote_id: 'cp-one', line_item_name: 'CREDIT - Remove tub', total_price: -200 }],
      materialLineItems: [],
    });
    await expect(page.getByText('Credits Applied')).toHaveCount(0);
  });

  test('credits on a quote without a parent are ignored', async ({ page }) => {
    await openContracts(page, {
      serviceLineItems: [{ id: 'x', quote_id: 'cp-standalone', line_item_name: 'CREDIT — Standalone', total_price: -500 }],
      materialLineItems: [],
    });
    await expect(page.getByText('Credits Applied')).toHaveCount(0);
  });

  test('credits on an inactive add-on are ignored', async ({ page }) => {
    await openContracts(page, {
      serviceLineItems: [{ id: 'x', quote_id: 'cp-inactive', line_item_name: 'CREDIT — Gone', total_price: -300 }],
      materialLineItems: [],
    });
    await expect(page.getByText('Credits Applied')).toHaveCount(0);
  });

  test('the row counts the credit items and shows the negated amount', async ({ page }) => {
    await openContracts(page);
    const row = page.getByRole('link', { name: /Credit Customer One/ });
    await expect(row).toContainText('F-2001 · 2 credit items');
    await expect(row).toContainText('−$300.00');
  });

  test('a single credit item is labelled in the singular', async ({ page }) => {
    await openContracts(page, {
      serviceLineItems: [{ id: 'x', quote_id: 'cp-one', line_item_name: 'CREDIT — One', total_price: -42 }],
      materialLineItems: [],
    });
    await expect(page.getByRole('link', { name: /Credit Customer One/ })).toContainText('1 credit item');
  });

  test('add-ons are ordered by credited amount, largest first', async ({ page }) => {
    await openContracts(page, {
      serviceLineItems: [
        { id: 'a', quote_id: 'cp-one', line_item_name: 'CREDIT — Small', total_price: -100 },
        { id: 'b', quote_id: 'cp-two', line_item_name: 'CREDIT — Large', total_price: -900 },
      ],
      materialLineItems: [],
    });
    const rows = page.locator('a[href*="/quote/"]', { hasText: 'credit item' });
    await expect(rows.first()).toContainText('Credit Customer Two');
    await expect(rows.last()).toContainText('Credit Customer One');
  });

  test('a credit row links to the add-on contract it credits', async ({ page }) => {
    await openContracts(page);
    await expect(page.getByRole('link', { name: /Credit Customer One/ })).toHaveAttribute('href', /\/quote\/cp-one$/);
  });

  test('two add-ons with credits both count in the badge', async ({ page }) => {
    await openContracts(page, {
      serviceLineItems: [
        { id: 'a', quote_id: 'cp-one', line_item_name: 'CREDIT — A', total_price: -10 },
        { id: 'b', quote_id: 'cp-two', line_item_name: 'CREDIT — B', total_price: -20 },
      ],
      materialLineItems: [],
    });
    await expect(page.getByText('Credits Applied').locator('..')).toContainText('2');
  });
});

// ---------------------------------------------------------------------------
// Subcontractor payables
// ---------------------------------------------------------------------------

const payables = {
  rows: [
    {
      subcontractorId: 'sub-a', name: 'Alpha Plumbing', email: 'alpha@example.invalid', phone: '4165550111',
      trade: 'Plumbing', status: 'Pending', jobCount: 2, totalOwed: 1000, totalPaid: 250, totalExtras: 0,
      jobs: [
        { quoteId: 'q1', quoteNumber: 'J-9001', customerName: 'Bathroom Reno Co', trade: 'Plumbing', date: '2026-10-01', jobTotal: 1000, balanceDue: 750, status: 'Pending' },
        { quoteId: 'q2', quoteNumber: 'J-9002', customerName: 'Kitchen Reno Co', trade: 'Plumbing', date: '2026-10-02', jobTotal: 500, balanceDue: 250, status: 'Pending' },
      ],
    },
    {
      subcontractorId: 'sub-b', name: 'Beta Tile', email: 'beta@example.invalid', phone: '',
      trade: 'Tile', status: 'Paid', jobCount: 1, totalOwed: 500, totalPaid: 500, totalExtras: 120,
      jobs: [
        { quoteId: 'q3', quoteNumber: 'J-9003', customerName: 'Tile Job Co', trade: 'Tile', date: '2026-10-03', jobTotal: 500, balanceDue: 0, status: 'Paid' },
      ],
    },
  ],
};

async function openPayables(page, overrides = {}) {
  const app = await mockApp(page, { user: adminUser, quotes: [], subcontractorPayables: payables, ...overrides });
  await app.open('/subcontractor-payments');
  await expect(page.getByRole('heading', { name: 'Subcontractor Payments' })).toBeVisible();
  return app;
}

const summary = (page, label) =>
  page.getByText(label, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-lg")][1]');

test.describe('Subcontractor payables — summary and rows', () => {
  test('the page presents the assigned-jobs card', async ({ page }) => {
    await openPayables(page);
    await expect(page.getByText('Assigned Jobs & Amounts Due')).toBeVisible();
  });

  test('Total Owed sums the owed balances of every row', async ({ page }) => {
    await openPayables(page);
    await expect(summary(page, 'Total Owed')).toContainText('1,500.00');
  });

  test('Total Paid sums what was already released', async ({ page }) => {
    await openPayables(page);
    await expect(summary(page, 'Total Paid')).toContainText('750.00');
  });

  test('Pending counts only rows still awaiting payment', async ({ page }) => {
    await openPayables(page);
    await expect(summary(page, 'Pending')).toContainText('1');
  });

  test('a row shows the subcontractor, its trade and its status', async ({ page }) => {
    await openPayables(page);
    const row = page.getByText('Alpha Plumbing', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-lg")][1]');
    await expect(row).toContainText('Plumbing');
    await expect(row).toContainText('Pending');
  });

  test('a row pluralises its job count', async ({ page }) => {
    await openPayables(page);
    await expect(page.getByText('Alpha Plumbing', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-lg")][1]')).toContainText('2 jobs');
    await expect(page.getByText('Beta Tile', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-lg")][1]')).toContainText('1 job');
  });

  test('a row prints its owed and paid amounts', async ({ page }) => {
    await openPayables(page);
    const row = page.getByText('Alpha Plumbing', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-lg")][1]');
    await expect(row).toContainText('1,000.00');
    await expect(row).toContainText('250.00');
  });

  test('an Extras line appears only when extras were charged', async ({ page }) => {
    await openPayables(page);
    await expect(page.getByText('Beta Tile', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-lg")][1]')).toContainText('120.00');
    await expect(page.getByText('Alpha Plumbing', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-lg")][1]')).not.toContainText('Extras');
  });

  test('the row carries the subcontractor email', async ({ page }) => {
    await openPayables(page);
    await expect(page.getByText('Alpha Plumbing', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-lg")][1]')).toContainText('alpha@example.invalid');
  });

  test('search matches the subcontractor name', async ({ page }) => {
    await openPayables(page);
    await page.getByPlaceholder('Search subcontractor or customer...').fill('Beta');
    await expect(page.getByText('Beta Tile', { exact: true })).toBeVisible();
    await expect(page.getByText('Alpha Plumbing', { exact: true })).toHaveCount(0);
  });

  test('search also matches a customer on one of the assigned jobs', async ({ page }) => {
    await openPayables(page);
    await page.getByPlaceholder('Search subcontractor or customer...').fill('Bathroom Reno');
    await expect(page.getByText('Alpha Plumbing', { exact: true })).toBeVisible();
    await expect(page.getByText('Beta Tile', { exact: true })).toHaveCount(0);
  });

  test('the trade filter narrows to one trade', async ({ page }) => {
    await openPayables(page);
    await page.getByRole('combobox').first().click();
    await page.getByRole('option', { name: 'Tile' }).click();
    await expect(page.getByText('Beta Tile', { exact: true })).toBeVisible();
    await expect(page.getByText('Alpha Plumbing', { exact: true })).toHaveCount(0);
  });

  test('the status filter narrows to pending subcontractors', async ({ page }) => {
    await openPayables(page);
    await page.getByRole('combobox').nth(1).click();
    await page.getByRole('option', { name: 'Pending' }).click();
    await expect(page.getByText('Alpha Plumbing', { exact: true })).toBeVisible();
    await expect(page.getByText('Beta Tile', { exact: true })).toHaveCount(0);
  });

  test('the summary follows the active filters', async ({ page }) => {
    await openPayables(page);
    await page.getByRole('combobox').nth(1).click();
    await page.getByRole('option', { name: 'Paid' }).click();
    await expect(summary(page, 'Total Owed')).toContainText('500.00');
    await expect(summary(page, 'Total Paid')).toContainText('500.00');
    await expect(summary(page, 'Pending')).toContainText('0');
  });

  test('expanding a row reveals the per-job balance table', async ({ page }) => {
    await openPayables(page);
    await page.getByText('Alpha Plumbing', { exact: true }).click();
    await expect(page.getByRole('columnheader', { name: 'Quote #' })).toBeVisible();
    await expect(page.getByText('J-9001')).toBeVisible();
    await expect(page.getByText('Bathroom Reno Co')).toBeVisible();
  });

  test('collapsing the row hides the job table again', async ({ page }) => {
    await openPayables(page);
    await page.getByText('Alpha Plumbing', { exact: true }).click();
    await expect(page.getByText('J-9001')).toBeVisible();
    await page.getByText('Alpha Plumbing', { exact: true }).click();
    await expect(page.getByText('J-9001')).toHaveCount(0);
  });

  test('no assigned subcontractors renders the empty state', async ({ page }) => {
    await openPayables(page, { subcontractorPayables: { rows: [] } });
    await expect(page.getByText('No subcontractors currently assigned to sold jobs.')).toBeVisible();
  });

  test('a filter that matches nothing says so', async ({ page }) => {
    await openPayables(page);
    await page.getByPlaceholder('Search subcontractor or customer...').fill('no-such-sub');
    await expect(page.getByText('No subcontractors match the current filters.')).toBeVisible();
  });
});