import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Stale Quotes Cleanup — the admin tool for purging untouched Pending quotes.
 *
 * Grounded in src/pages/StaleQuotes.jsx:
 *  - the admin-only gate ("Admin access required.") for any other role;
 *  - the h1 "Stale Quotes Cleanup" and its helper line;
 *  - five bucket cards (7+ / 14+ / 30+ / 60+ / 90+) whose count is computed over
 *    the Pending quotes and whose click sets the threshold;
 *  - the threshold Select (7/14/30/60/90, default 30) and the list it filters,
 *    sorted oldest-first with the header row Customer / Quote #, Sales Rep,
 *    Region, Last Updated, Stale Duration;
 *  - the staleness badge bands (plain, 30+, 60+, 90+);
 *  - select-all / per-row selection, the "Delete <n> Selected" action, its
 *    confirm dialog ("Confirm Deletion" + the cascade warning), Cancel, and the
 *    result banner after the cascade delete of line items and reports.
 */

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n) => new Date(Date.now() - n * DAY).toISOString();

const quote = (o = {}) => ({
  id: 'q1',
  quote_number: 'TC-9001',
  customer_name: 'Ada Old',
  customer_email: 'ada@example.invalid',
  status: 'Pending',
  sales_rep_name: 'Jordan Rep',
  region: 'Ontario',
  total: 5000,
  is_active: true,
  is_deleted: false,
  updated_date: daysAgo(100),
  ...o,
});

const QUOTES = () => [
  quote(),
  quote({ id: 'q2', quote_number: 'TC-9002', customer_name: 'Bob Mid', sales_rep_name: 'Casey Manager', region: 'Quebec', updated_date: daysAgo(45) }),
  quote({ id: 'q3', quote_number: 'TC-9003', customer_name: 'Cleo New', updated_date: daysAgo(10) }),
  quote({ id: 'q4', quote_number: 'TC-9004', customer_name: 'Sold Sam', status: 'Sold', updated_date: daysAgo(200) }),
];

const bucketCount = (page, label) =>
  page.getByText(label).locator('xpath=preceding-sibling::div[1]');

const headerRow = (page) =>
  page.getByText('Customer / Quote #').locator('xpath=..');

const rows = (page) => page.locator('.divide-y > div');

async function openStale(page, quotes = QUOTES(), user) {
  const app = await mockApp(page, { quotes, ...(user ? { user } : {}) });
  await app.open('/stale-quotes');
  return app;
}

test.describe('stale quotes — access', () => {
  test('an admin sees the cleanup tool and what it does', async ({ page }) => {
    await openStale(page);
    await expect(page.getByRole('heading', { name: 'Stale Quotes Cleanup', level: 1 })).toBeVisible();
    await expect(page.getByText('Identify and delete unused Pending quotes to free up space')).toBeVisible();
  });

  test('any other role is refused', async ({ page }) => {
    await openStale(page, QUOTES(), { role: 'user', full_name: 'Jordan Rep', email: 'rep@example.invalid', id: 'rep1', passcode_verified: true, region: 'Ontario' });
    await expect(page.getByText('Admin access required.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Stale Quotes Cleanup' })).toHaveCount(0);
  });
});

test.describe('stale quotes — ageing buckets', () => {
  test('counts Pending quotes in every ageing bucket', async ({ page }) => {
    await openStale(page);
    await expect(bucketCount(page, '7+ days stale')).toHaveText('3');
    await expect(bucketCount(page, '14+ days stale')).toHaveText('2');
    await expect(bucketCount(page, '30+ days stale')).toHaveText('2');
    await expect(bucketCount(page, '60+ days stale')).toHaveText('1');
    await expect(bucketCount(page, '90+ days stale')).toHaveText('1');
  });

  test('never counts a sold quote as stale', async ({ page }) => {
    await openStale(page);
    await expect(page.getByText('Sold Sam')).toHaveCount(0);
  });

  test('the default 30-day window lists only quotes past it', async ({ page }) => {
    await openStale(page);
    await expect(page.getByText('Ada Old')).toBeVisible();
    await expect(page.getByText('Bob Mid')).toBeVisible();
    await expect(page.getByText('Cleo New')).toHaveCount(0);
  });

  test('clicking a bucket tightens the window', async ({ page }) => {
    await openStale(page);
    await page.getByText('60+ days stale').click();
    await expect(page.getByText('Bob Mid')).toHaveCount(0);
    await expect(page.getByText('Ada Old')).toBeVisible();
  });
});

test.describe('stale quotes — list', () => {
  test('the table names every column a reviewer needs', async ({ page }) => {
    await openStale(page);
    for (const column of ['Customer / Quote #', 'Sales Rep', 'Region', 'Last Updated', 'Stale Duration']) {
      await expect(page.getByText(column, { exact: true })).toBeVisible();
    }
  });

  test('a row carries the customer, quote number, rep and region', async ({ page }) => {
    await openStale(page);
    const row = rows(page).first();
    await expect(row).toContainText('Ada Old');
    await expect(row).toContainText('TC-9001');
    await expect(row).toContainText('Jordan Rep');
    await expect(row).toContainText('Ontario');
  });

  test('the staleness badge names its band', async ({ page }) => {
    await openStale(page);
    await expect(rows(page).first()).toContainText('100d — 90+ days');
    await expect(page.getByText('45d — 30+ days')).toBeVisible();
  });

  test('the oldest quote is listed first', async ({ page }) => {
    await openStale(page);
    await expect(rows(page).first()).toContainText('Ada Old');
    await expect(rows(page).nth(1)).toContainText('Bob Mid');
  });

});

test.describe('stale quotes — selection and deletion', () => {
  test('selecting every row reports the selection', async ({ page }) => {
    await openStale(page);
    await headerRow(page).getByRole('button').first().click();
    await expect(page.getByText('2 quotes · 2 selected')).toBeVisible();
    await expect(page.getByRole('button', { name: /Delete 2 Selected/ })).toBeVisible();
  });

  test('selecting one row counts only that row', async ({ page }) => {
    await openStale(page);
    await rows(page).first().getByRole('button').first().click();
    await expect(page.getByText('2 quotes · 1 selected')).toBeVisible();
  });

  test('Delete asks for confirmation and spells out the cascade', async ({ page }) => {
    await openStale(page);
    await headerRow(page).getByRole('button').first().click();
    await page.getByRole('button', { name: /Delete 2 Selected/ }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Confirm Deletion')).toBeVisible();
    await expect(dialog).toContainText('permanently delete');
    await expect(dialog).toContainText('service lines, material lines, and reports');
    await expect(dialog).toContainText('cannot be undone');
  });

  test('Cancel leaves the quotes in place', async ({ page }) => {
    const app = await openStale(page);
    await headerRow(page).getByRole('button').first().click();
    await page.getByRole('button', { name: /Delete 2 Selected/ }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect(app.writes.filter((w) => w.entity === 'Quote' && w.method === 'DELETE')).toHaveLength(0);
    await expect(page.getByText('Ada Old')).toBeVisible();
  });

  test('confirming deletes the selected quotes and reports the result', async ({ page }) => {
    const app = await openStale(page);
    await headerRow(page).getByRole('button').first().click();
    await page.getByRole('button', { name: /Delete 2 Selected/ }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: /Delete 2 Quotes/ }).click();
    await expect(page.getByText(/Deleted 2 quotes/)).toBeVisible();
    const deletes = app.writes.filter((w) => w.entity === 'Quote' && w.method === 'DELETE');
    expect(deletes).toHaveLength(2);
  });

  test('after the cleanup the window is empty', async ({ page }) => {
    await openStale(page);
    await headerRow(page).getByRole('button').first().click();
    await page.getByRole('button', { name: /Delete 2 Selected/ }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: /Delete 2 Quotes/ }).click();
    await expect(page.getByText(/No Pending quotes older than 30 days/)).toBeVisible();
  });
});