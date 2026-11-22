import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Quote merge dialog (Batch P3).
 *
 * Merge combines several quotes into one contract. The rules pinned here are the
 * ones that decide whether the wrong quotes can be combined:
 *
 *   - a Sold, Paid in Full or already-Merged quote is never offered
 *   - at least two quotes are required before the action is enabled
 *   - once one quote is picked, quotes for a different customer are disabled
 *   - the combined total shown is the sum of the selected quotes
 *   - the request carries exactly the selected ids, and a success navigates to
 *     the merged quote while a failure keeps the user in place
 *
 * Fully mocked: no production record is read or written.
 */

const A = 'aaaaaaaaaaaaaaaaaaaaaaa1';
const B = 'aaaaaaaaaaaaaaaaaaaaaaa2';
const C = 'aaaaaaaaaaaaaaaaaaaaaaa3';
const SOLD = 'aaaaaaaaaaaaaaaaaaaaaaa4';
const MERGED = 'aaaaaaaaaaaaaaaaaaaaaaa5';

const quote = (id, extra = {}) => ({
  id,
  customer_name: 'Merge Customer',
  quote_number: 'TC-' + id.slice(-1),
  renovation_type: '3PC Bathroom',
  status: 'New',
  is_active: true,
  region: 'Ontario',
  sales_rep_name: 'Fixture Admin',
  sales_rep_email: 'fixture@example.invalid',
  quote_date: '2026-10-20',
  created_date: '2026-10-20T01:00:00Z',
  total: 1000,
  ...extra,
});

const fixtures = () => ({
  quotes: [
    quote(A, { quote_number: 'TC-A', total: 1000 }),
    quote(B, { quote_number: 'TC-B', total: 500 }),
    quote(C, { quote_number: 'TC-C', customer_name: 'Other Customer', total: 750 }),
    quote(SOLD, { quote_number: 'TC-SOLD', status: 'Sold', total: 2000 }),
    quote(MERGED, { quote_number: 'TC-MERGED-SRC', status: 'Merged', total: 300 }),
  ],
});

/** Open the Quotes list and the merge dialog. */
async function openMergeDialog(page, f) {
  await f.open('/quotes');
  await page.getByRole('button', { name: 'Merge Quotes' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Select 2 or more quotes to combine')).toBeVisible();
  return dialog;
}

const row = (dialog, quoteNumber) => dialog.locator('label').filter({ hasText: quoteNumber });
const mergeButton = (dialog) => dialog.getByRole('button', { name: /Merge\s*\d*\s*Quotes/ });

test.describe('Quote merge — eligibility', () => {
  test('a sold quote is not offered for merging', async ({ page }) => {
    const f = await mockApp(page, fixtures());
    const dialog = await openMergeDialog(page, f);

    await expect(dialog.getByText('TC-SOLD')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('an already-merged quote is not offered for merging', async ({ page }) => {
    const f = await mockApp(page, fixtures());
    const dialog = await openMergeDialog(page, f);

    await expect(dialog.getByText('TC-MERGED-SRC')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('mergeable quotes are listed with their quote number and customer', async ({ page }) => {
    const f = await mockApp(page, fixtures());
    const dialog = await openMergeDialog(page, f);

    await expect(row(dialog, 'TC-A')).toHaveCount(1);
    await expect(row(dialog, 'TC-B')).toHaveCount(1);
    expect(f.errors).toEqual([]);
  });

  test('an empty mergeable list says so instead of showing a blank panel', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote(SOLD, { status: 'Sold' })] });
    const dialog = await openMergeDialog(page, f);

    await expect(dialog.getByText('No quotes found')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('search narrows the list to the matching customer', async ({ page }) => {
    const f = await mockApp(page, fixtures());
    const dialog = await openMergeDialog(page, f);

    await dialog.getByPlaceholder('Search by customer or quote number...').fill('Other');
    await expect(row(dialog, 'TC-C')).toHaveCount(1);
    await expect(row(dialog, 'TC-A')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Quote merge — selection rules', () => {
  test('the merge action stays disabled with one quote selected', async ({ page }) => {
    const f = await mockApp(page, fixtures());
    const dialog = await openMergeDialog(page, f);

    await row(dialog, 'TC-A').getByRole('checkbox').click();
    await expect(mergeButton(dialog)).toBeDisabled();
    expect(f.errors).toEqual([]);
  });

  test('the merge action is enabled once two quotes are selected', async ({ page }) => {
    const f = await mockApp(page, fixtures());
    const dialog = await openMergeDialog(page, f);

    await row(dialog, 'TC-A').getByRole('checkbox').click();
    await row(dialog, 'TC-B').getByRole('checkbox').click();
    await expect(mergeButton(dialog)).toBeEnabled();
    expect(f.errors).toEqual([]);
  });

  test('the combined total is the sum of the selected quotes', async ({ page }) => {
    const f = await mockApp(page, fixtures());
    const dialog = await openMergeDialog(page, f);

    await row(dialog, 'TC-A').getByRole('checkbox').click();
    await row(dialog, 'TC-B').getByRole('checkbox').click();
    // 1,000 + 500
    await expect(dialog.getByText('Combined Total:')).toContainText('1,500.00');
    expect(f.errors).toEqual([]);
  });

  test('a quote for a different customer cannot be added to the merge', async ({ page }) => {
    const f = await mockApp(page, fixtures());
    const dialog = await openMergeDialog(page, f);

    await row(dialog, 'TC-A').getByRole('checkbox').click();
    await expect(row(dialog, 'TC-C').getByRole('checkbox')).toBeDisabled();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Quote merge — the request and its outcome', () => {
  test('merging sends exactly the selected quote ids', async ({ page }) => {
    const f = await mockApp(page, fixtures());
    const dialog = await openMergeDialog(page, f);

    await row(dialog, 'TC-A').getByRole('checkbox').click();
    await row(dialog, 'TC-B').getByRole('checkbox').click();
    await mergeButton(dialog).click();

    const call = await f.waitForWrite((w) => w.fn === 'mergeQuotes');
    expect([...call.body.quoteIds].sort()).toEqual([A, B].sort());
    expect(f.errors).toEqual([]);
  });

  test('a successful merge opens the merged quote', async ({ page }) => {
    const f = await mockApp(page, fixtures());
    const dialog = await openMergeDialog(page, f);

    await row(dialog, 'TC-A').getByRole('checkbox').click();
    await row(dialog, 'TC-B').getByRole('checkbox').click();
    await mergeButton(dialog).click();

    await expect(page).toHaveURL(new RegExp('/quote/' + A));
    expect(f.errors).toEqual([]);
  });

  test('a successful merge confirms which quote number was created', async ({ page }) => {
    const f = await mockApp(page, fixtures());
    const dialog = await openMergeDialog(page, f);

    await row(dialog, 'TC-A').getByRole('checkbox').click();
    await row(dialog, 'TC-B').getByRole('checkbox').click();
    await mergeButton(dialog).click();

    await expect(page.getByText('Merged into Quote TC-MERGED-1')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('a failed merge shows the server reason and does not navigate away', async ({ page }) => {
    const f = await mockApp(page, {
      ...fixtures(),
      mergeQuotesFail: { error: 'Quotes belong to different customers', status: 400 },
    });
    const dialog = await openMergeDialog(page, f);

    await row(dialog, 'TC-A').getByRole('checkbox').click();
    await row(dialog, 'TC-B').getByRole('checkbox').click();
    await mergeButton(dialog).click();

    await expect(page.getByText('Quotes belong to different customers')).toBeVisible();
    await expect(page).toHaveURL(/\/quotes/);
    expect(f.errors).toEqual([]);
  });
});