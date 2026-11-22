import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Quote Builder — line-item CRUD, totals, and save-gate validation (Batch 3).
 *
 * Fully mocked against the real build. Verifies:
 *  - the save gate blocks the PUT when required fields are missing and surfaces
 *    the validation banner (no silent partial save);
 *  - a valid quote issues exactly one Quote PUT with computed totals;
 *  - the Calculations panel renders Services Total / Subtotal / Total from the
 *    seeded line items using the real formatCurrency formatter ($-stripped);
 *  - "Add Service Line" increases the visible line-item count.
 *
 * Save-gate rules (verified in QuoteBuilder.jsx saveQuote):
 *  - requires customer_name, renovation_type, quote_date, sales_rep_name,
 *    region, lead_id, store_number (unless private lead);
 *  - requires a site_visit_date on the QuoteReport (unless AFS add-on);
 *  - requires at least one service line item.
 * On failure it setValidationErrors + setMissingFields then returns false
 * BEFORE any await, so no Quote PUT is issued.
 */

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';

const quote = (id, name, extra = {}) => ({
  id,
  customer_name: name,
  customer_email: name.toLowerCase() + '@example.invalid',
  customer_phone: '4165550100',
  customer_id: 'dddddddddddddddddddddddd',
  quote_number: 'TC-FIX-' + id.toUpperCase(),
  renovation_type: '3PC Bathroom',
  status: 'New',
  is_active: true,
  region: 'Ontario',
  sales_rep_name: 'Fixture Admin',
  sales_rep_email: 'fixture@example.invalid',
  store_number: '7001',
  store_name: 'Fixture Store',
  district: 'GTA',
  lead_id: 'eeeeeeeeeeeeeeeeeeeeeeee',
  quote_date: '2026-10-23',
  created_date: '2026-10-23T01:00:00Z',
  updated_date: '2026-10-23T01:00:00Z',
  tax_rate: 13,
  subtotal: 0,
  total: 0,
  ...extra,
});

const service = (id, quoteId, name, total, extra = {}) => ({
  id,
  quote_id: quoteId,
  service_type: 'Plumbing',
  line_item_name: name,
  quantity: 1,
  unit_price: total,
  total_price: total,
  is_optional: false,
  approval_status: 'Approved',
  ...extra,
});

const emailInput = (page) => page.locator('[data-tour="customer-section"] input[type="email"]');

// Wait until the quote record and all sub-record queries have resolved, so a
// manual Save click reaches the validation gate instead of the "still loading"
// early return.
async function waitForReady(page) {
  await expect(emailInput(page)).toHaveValue('alice@example.invalid');
  await expect(page.getByText('Loading related quote records', { exact: false })).toBeHidden();
}

test.describe('Quote Builder — save gate', () => {
  test('blocks the save when there are no service line items (no PUT, validation banner)', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote(A, 'Alice')],
      // Site visit date present so ONLY the services check fails.
      quoteReports: [{ id: 'r1', quote_id: A, site_visit_date: '2026-10-15', p3_verified: false }],
      // No serviceLineItems.
    });
    await f.open('/quote/' + A);
    await waitForReady(page);

    await page.locator('[data-tour="save-quote-btn"]').click();

    // Validation banner surfaces the exact gate message.
    await expect(page.getByText('At least one service line item is required')).toBeVisible();
    // The gate returned false before any await — no Quote PUT was issued.
    const quotePuts = f.writes.filter((w) => w.entity === 'Quote' && w.method === 'PUT');
    expect(quotePuts).toHaveLength(0);
    expect(f.errors).toEqual([]);
  });

  test('blocks the save when the site visit date is missing (no PUT)', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote(A, 'Alice')],
      serviceLineItems: [service('sl1', A, 'Tub rough-in', 500)],
      // No quoteReport → no site_visit_date.
    });
    await f.open('/quote/' + A);
    await waitForReady(page);

    await page.locator('[data-tour="save-quote-btn"]').click();

    await expect(page.getByText('Site visit date is required')).toBeVisible();
    const quotePuts = f.writes.filter((w) => w.entity === 'Quote' && w.method === 'PUT');
    expect(quotePuts).toHaveLength(0);
    expect(f.errors).toEqual([]);
  });

  test('a valid quote issues exactly one Quote PUT with computed totals', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote(A, 'Alice')],
      quoteReports: [{ id: 'r1', quote_id: A, site_visit_date: '2026-10-15', p3_verified: false }],
      serviceLineItems: [service('sl1', A, 'Tub rough-in', 500)],
    });
    await f.open('/quote/' + A);
    await waitForReady(page);

    await page.locator('[data-tour="save-quote-btn"]').click();

    await expect.poll(
      () => f.writes.filter((w) => w.entity === 'Quote' && w.method === 'PUT').length,
    ).toBe(1);
    const put = f.writes.find((w) => w.entity === 'Quote' && w.method === 'PUT');
    // Totals are computed from the line item and written back: 500 service →
    // subtotal 500, 13% tax → 65, total 565.
    expect(put.body.service_total).toBe(500);
    expect(put.body.subtotal).toBe(500);
    expect(put.body.total).toBe(565);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Quote Builder — totals panel', () => {
  test('Services Total reflects the seeded service line item', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote(A, 'Alice')],
      quoteReports: [{ id: 'r1', quote_id: A, site_visit_date: '2026-10-15' }],
      serviceLineItems: [service('sl1', A, 'Tub rough-in', 500)],
    });
    await f.open('/quote/' + A);
    await waitForReady(page);

    await expect(page.getByText('Services Total')).toBeVisible();
    // formatCurrency(500) -> "500.00" (en-CA currency, $ stripped).
    await expect(page.getByText('500.00').first()).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('Subtotal and Total render formatted currency from the line items', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote(A, 'Alice', { tax_rate: 13 })],
      quoteReports: [{ id: 'r1', quote_id: A, site_visit_date: '2026-10-15' }],
      serviceLineItems: [service('sl1', A, 'Full bath rough-in', 1000)],
    });
    await f.open('/quote/' + A);
    await waitForReady(page);

    // Other panels on the builder also print "Total", so scope to the totals
    // block that owns the Subtotal row.
    const totalsBlock = page.getByText('Subtotal', { exact: true }).locator('xpath=../..');
    await expect(totalsBlock).toContainText('Subtotal');
    await expect(totalsBlock).toContainText('1,000.00');
    await expect(totalsBlock.getByText('Total', { exact: true })).toBeVisible();
    // 1000 + 13% tax = 1130.
    await expect(totalsBlock).toContainText('1,130.00');
    expect(f.errors).toEqual([]);
  });
});

test.describe('Quote Builder — line-item add', () => {
  test('Add Service Line increases the visible line-item count', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote(A, 'Alice')],
      quoteReports: [{ id: 'r1', quote_id: A, site_visit_date: '2026-10-15' }],
      serviceLineItems: [service('sl1', A, 'Tub rough-in', 500)],
    });
    await f.open('/quote/' + A);
    await waitForReady(page);

    // The services section renders no count label, so count the visible rows
    // via each row's own remove control (:visible skips the duplicate mobile
    // rendering of the same rows).
    const rowDeletes = page.locator('button[class*="hover:text-destructive"]:visible');
    // Calibrate on the seeded rows instead of hardcoding how many remove
    // controls one line contributes: a saved row and a freshly added, empty row
    // do not render the same control set.
    const before = await rowDeletes.count();

    await page.getByRole('button', { name: 'Add Service Line' }).first().click();

    // The click appends a new editable line, so the visible row count must grow.
    await expect.poll(() => rowDeletes.count()).toBeGreaterThan(before);
    expect(f.errors).toEqual([]);
  });
});