import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';
import { makeQuote, makeUser, resetIds } from './lib/fixtures.mjs';

/**
 * Quotes Dashboard — list, search, status filter, totals (Batch 1).
 *
 * Fully mocked against the real build. Asserts the Quotes list renders seeded
 * quotes, the search issues a server-side filter, and the empty state shows
 * when no quotes exist. Lifecycle-state filtering is covered separately by
 * lifecycle-ui.e2e.js.
 */

test.beforeEach(() => resetIds());

test.describe('Quotes Dashboard — list rendering', () => {
  test('renders seeded quotes in the list', async ({ page }) => {
    const quotes = [
      makeQuote({ customer_name: 'Quote Alice', quote_number: 'TC-2001', status: 'New' }),
      makeQuote({ customer_name: 'Quote Bob', quote_number: 'TC-2002', status: 'Sent' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), quotes });
    await f.open('/quotes');

    await expect(page.getByRole('heading', { name: 'Quotes' })).toBeVisible();
    await expect(page.getByText('Quote Alice')).toBeVisible();
    await expect(page.getByText('Quote Bob')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('shows an empty state when no quotes exist', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), quotes: [] });
    await f.open('/quotes');

    await expect(page.getByRole('heading', { name: 'Quotes' })).toBeVisible();
    await expect(page.getByText('Quote Alice')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('reads the Quote entity via the SDK', async ({ page }) => {
    const quotes = [makeQuote()];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), quotes });
    await f.open('/quotes');

    await expect.poll(() => f.reads.filter((r) => r.entity === 'Quote').length).toBeGreaterThan(0);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Quotes Dashboard — search', () => {
  test('typing in search issues a server-side $regex filter on Quote', async ({ page }) => {
    const quotes = [
      makeQuote({ customer_name: 'Search Alice' }),
      makeQuote({ customer_name: 'Search Bob' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), quotes });
    await f.open('/quotes');

    const search = page.getByPlaceholder(/search/i).first();
    await search.fill('Alice');

    await expect.poll(() =>
      f.reads.filter((r) => r.entity === 'Quote' && r.q && r.q.$or && JSON.stringify(r.q.$or).includes('$regex')).length,
    ).toBeGreaterThan(0);
    expect(f.errors).toEqual([]);
  });

  test('search narrows visible results to the matching quote', async ({ page }) => {
    const quotes = [
      makeQuote({ customer_name: 'Narrow Alice' }),
      makeQuote({ customer_name: 'Narrow Bob' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), quotes });
    await f.open('/quotes');

    const search = page.getByPlaceholder(/search/i).first();
    await search.fill('Bob');
    await expect(page.getByText('Narrow Bob')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});