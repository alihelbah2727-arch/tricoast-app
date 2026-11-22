import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';
import { makeLead, makeQuote, makeUser, resetIds } from './lib/fixtures.mjs';

/**
 * Sales Dashboard — scope toggle, search propagation, role-gated tabs (Batch 1).
 *
 * Fully mocked against the real build. The Sales dashboard's command strip
 * doubles as a Lead/Quote record-type switcher; these tests verify the scope
 * toggle changes the active record view and that search filters the active
 * list. Role-gated tab visibility is covered by role-access.e2e.js.
 */

test.beforeEach(() => resetIds());

test.describe('Sales Dashboard — scope toggle', () => {
  test('defaults to the Quotes record view', async ({ page }) => {
    const leads = [makeLead({ customer_name: 'Scope Lead' })];
    const quotes = [makeQuote({ customer_name: 'Scope Quote' })];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads, quotes });
    await f.open('/sales');

    await expect(page.getByRole('heading', { name: 'Sales' })).toBeVisible();
    // SalesDashboard defaults its record scope to quotes, so the quote search
    // box is the one on screen.
    await expect(page.getByPlaceholder(/search quotes/i)).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('switching to the Lead scope swaps in the leads search box', async ({ page }) => {
    const leads = [makeLead({ customer_name: 'Scope Lead' })];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads });
    await f.open('/sales');

    await page.getByRole('button', { name: 'Lead', exact: true }).click();
    await expect(page.getByPlaceholder(/search leads/i)).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('switching to the Quote scope shows quotes instead of leads', async ({ page }) => {
    const leads = [makeLead({ customer_name: 'Scope Lead' })];
    const quotes = [makeQuote({ customer_name: 'Scope Quote' })];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads, quotes });
    await f.open('/sales');

    await page.getByRole('button', { name: 'Quote', exact: true }).click();
    await expect(page.getByText('Scope Quote')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Sales Dashboard — search propagation', () => {
  test('search filters the active Leads list', async ({ page }) => {
    const leads = [
      makeLead({ customer_name: 'Dash Lead Alpha' }),
      makeLead({ customer_name: 'Dash Lead Beta' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads });
    await f.open('/sales');

    await page.getByRole('button', { name: 'Lead', exact: true }).click();
    const search = page.getByPlaceholder(/search leads/i);
    await search.fill('Alpha');
    // The lead list renders a desktop table plus a hidden mobile card copy.
    await expect(page.getByRole('table').getByText('Dash Lead Alpha')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('search narrows the lead list to matches only', async ({ page }) => {
    const leads = [
      makeLead({ customer_name: 'Dash Lead Alpha' }),
      makeLead({ customer_name: 'Dash Lead Beta' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads });
    await f.open('/sales');

    await page.getByRole('button', { name: 'Lead', exact: true }).click();
    const search = page.getByPlaceholder(/search leads/i);
    await search.fill('Alpha');

    // SalesSearchField debounces the term into the list beneath it; the contract
    // is that matches stay and non-matches leave.
    const table = page.getByRole('table');
    await expect(table.getByText('Dash Lead Alpha')).toBeVisible();
    await expect(table.getByText('Dash Lead Beta')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Sales Dashboard — daily briefing', () => {
  test('renders the daily briefing card for an admin', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }) });
    await f.open('/sales');

    await expect(page.getByRole('heading', { name: 'Daily briefing', exact: true })).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});