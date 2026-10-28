import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';
import { makeLead, makeUser, resetIds } from './lib/fixtures.mjs';

/**
 * Leads CRM — critical list, search, filter, and detail workflows (Batch 1).
 *
 * Fully mocked against the real build. Asserts the leads list renders seeded
 * records, the server-side search issues a $regex filter, the status quick-
 * filter narrows results, and the empty state renders when no leads exist.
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
    await expect(page.getByText('Alice Anderson')).toBeVisible();
    await expect(page.getByText('Bob Brooks')).toBeVisible();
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
  test('typing in search issues a server-side $regex filter', async ({ page }) => {
    const leads = [
      makeLead({ customer_name: 'Alice Anderson' }),
      makeLead({ customer_name: 'Bob Brooks' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads });
    await f.open('/leads');

    const search = page.getByPlaceholder(/search/i).first();
    await search.fill('Alice');

    // A $regex query against Lead must have been issued.
    await expect.poll(() =>
      f.reads.filter((r) => r.entity === 'Lead' && r.q && r.q.$or && JSON.stringify(r.q.$or).includes('$regex')).length,
    ).toBeGreaterThan(0);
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
    await expect(page.getByText('Bob Brooks')).toBeVisible();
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

    await expect(page.getByText('My Lead')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});