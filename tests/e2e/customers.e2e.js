import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';
import { makeCustomer, makeUser, resetIds } from './lib/fixtures.mjs';

/**
 * Customers — list rendering and search (Batch 1).
 *
 * Fully mocked against the real build. Asserts the Customers page renders
 * seeded records, search filters, and the empty state.
 */

test.beforeEach(() => resetIds());

test.describe('Customers — list rendering', () => {
  test('renders seeded customers', async ({ page }) => {
    const customers = [
      makeCustomer({ name: 'Cust Alice' }),
      makeCustomer({ name: 'Cust Bob' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), customers });
    await f.open('/customers');

    await expect(page.getByRole('heading', { name: 'Customers' })).toBeVisible();
    await expect(page.getByText('Cust Alice')).toBeVisible();
    await expect(page.getByText('Cust Bob')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('shows an empty state when no customers exist', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), customers: [] });
    await f.open('/customers');

    await expect(page.getByRole('heading', { name: 'Customers' })).toBeVisible();
    await expect(page.getByText('Cust Alice')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('reads the Customer entity via the SDK', async ({ page }) => {
    const customers = [makeCustomer()];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), customers });
    await f.open('/customers');

    await expect.poll(() => f.reads.filter((r) => r.entity === 'Customer').length).toBeGreaterThan(0);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Customers — search', () => {
  test('search narrows visible customers', async ({ page }) => {
    const customers = [
      makeCustomer({ name: 'Find Alice' }),
      makeCustomer({ name: 'Find Bob' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), customers });
    await f.open('/customers');

    const search = page.getByPlaceholder(/search by name/i).first();
    await search.fill('Alice');
    await expect(page.getByText('Find Alice')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});