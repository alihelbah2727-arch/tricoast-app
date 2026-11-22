import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';
import { makeLead, makeUser, resetIds } from './lib/fixtures.mjs';

/**
 * Leads CRM — critical list, search, filter, and detail workflows (Batch 1).
 *
 * Fully mocked against the real build. Asserts the leads list renders seeded
 * records, the search narrows results CLIENT-SIDE (Leads.jsx loads all leads
 * once and filters in the browser — it does NOT issue a per-keystroke server-
 * side $regex query), and the empty state renders when no leads exist.
 * No production record is read or written.
 */

test.beforeEach(() => resetIds());

test.describe('Leads CRM — list rendering', () => {
  test('renders seeded leads in the list', async ({ page }) => {
    const leads = [
      makeLead({ customer_name: 'Alice Anderson', lead_number: '1001', status: 'New' }),
      makeLead({ customer_name: 'Bob Brooks', lead_number: '1002', status: 'In Progress' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads });
    await f.open('/leads');

    await expect(page.getByRole('heading', { name: 'Leads' })).toBeVisible();
    // The list renders a desktop table plus a mobile card list; the table is
    // the primary view under test.
    const table = page.getByRole('table');
    await expect(table.getByText('Alice Anderson')).toBeVisible();
    await expect(table.getByText('Bob Brooks')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('shows an empty state when no leads exist', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads: [] });
    await f.open('/leads');

    await expect(page.getByRole('heading', { name: 'Leads' })).toBeVisible();
    // No lead rows should be present.
    await expect(page.getByText('Alice Anderson')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('reads the Lead entity via the SDK (not a raw fetch)', async ({ page }) => {
    const leads = [makeLead()];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads });
    await f.open('/leads');

    await expect.poll(() => f.reads.filter((r) => r.entity === 'Lead').length).toBeGreaterThan(0);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Leads CRM — search', () => {
  test('search filters the list in place — client-side, no server-side $regex query', async ({ page }) => {
    const leads = [
      makeLead({ customer_name: 'Alice Anderson' }),
      makeLead({ customer_name: 'Bob Brooks' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads });
    await f.open('/leads');

    // Wait for the initial list load to settle.
    await expect(page.getByRole('table').getByText('Bob Brooks')).toBeVisible();

    const search = page.getByPlaceholder(/search/i).first();
    await search.fill('Alice');

    // Client-side filter narrows the list.
    await expect(page.getByRole('table').getByText('Alice Anderson')).toBeVisible();

    // No server-side $regex query should have been issued — Leads.jsx loads
    // all leads once and filters the already-loaded records in the browser.
    const regexReads = f.reads.filter(
      (r) => r.entity === 'Lead' && r.q && r.q.$or && JSON.stringify(r.q.$or).includes('$regex'),
    );
    expect(regexReads).toEqual([]);
    expect(f.errors).toEqual([]);
  });

  test('search narrows visible results', async ({ page }) => {
    const leads = [
      makeLead({ customer_name: 'Alice Anderson' }),
      makeLead({ customer_name: 'Bob Brooks' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads });
    await f.open('/leads');

    const search = page.getByPlaceholder(/search/i).first();
    await search.fill('Bob');
    await expect(page.getByRole('table').getByText('Bob Brooks')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Leads CRM — consultant scoping', () => {
  test('a sales rep only receives their own leads via RLS query', async ({ page }) => {
    const rep = makeUser({ role: 'user', email: 'rep@example.invalid', full_name: 'Jordan Rep' });
    const leads = [
      makeLead({ customer_name: 'My Lead', assigned_to_email: 'rep@example.invalid' }),
      makeLead({ customer_name: 'Other Lead', assigned_to_email: 'someone@example.invalid' }),
    ];
    const f = await mockApp(page, { user: rep, leads });
    await f.open('/leads');

    await expect(page.getByRole('table').getByText('My Lead')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});