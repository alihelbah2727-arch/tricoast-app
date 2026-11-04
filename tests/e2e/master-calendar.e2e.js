import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';
import { makeLead, makeQuote, makeUser, resetIds } from './lib/fixtures.mjs';

/**
 * Master Calendar — event filters, role-gated filters, views (Batch 1).
 *
 * Fully mocked against the real build. Verifies the calendar renders seeded
 * site-visit events, consultants only see the four relevant event-type filter
 * chips (Site Visit, Job Start, AI Block, Follow-up), and the rep filter
 * dropdown is hidden for consultants since RLS scopes them to their own.
 */

test.beforeEach(() => resetIds());

test.describe('Master Calendar — admin rendering', () => {
  test('renders the calendar with a seeded site visit', async ({ page }) => {
    // The calendar opens on the CURRENT month, so the event must be seeded in it.
    // A hardcoded date drops out of view the moment the month rolls over.
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const leads = [makeLead({ customer_name: 'Cal Customer', site_visit_date: today })];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads });
    await f.open('/master-calendar');

    await expect(page.getByRole('heading', { name: 'Master Calendar' })).toBeVisible();
    // The site-visit chip includes the customer name. Scope to the chip itself:
    // the same customer also appears in the agenda row, whose accessible name is
    // "Site Visit — Cal Customer 3PC Bathroom", so a bare text match resolves to
    // two elements. The month chip carries the event title on its own `title`
    // ("Site Visit — Cal Customer — click for lead details").
    const siteVisitChip = page.locator('div[title^="Site Visit — Cal Customer"]');
    await expect(siteVisitChip).toBeVisible();
    await expect(siteVisitChip).toContainText('Cal Customer');
    expect(f.errors).toEqual([]);
  });

  test('admin sees the full set of event-type filter chips', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }) });
    await f.open('/master-calendar');

    await expect(page.getByRole('button', { name: 'Site Visit' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Job Start' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'AI Block' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Follow-up' })).toBeVisible();
    // Admins also see event types consultants don't.
    await expect(page.getByRole('button', { name: 'Material ETA' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Trade Start', exact: true })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('admin sees the rep filter dropdown', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }) });
    await f.open('/master-calendar');

    // The rep filter is a Select trigger, not a button.
    await expect(page.getByText('All reps', { exact: true })).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Master Calendar — consultant restrictions', () => {
  test('consultant only sees the four relevant event-type filters', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'user', email: 'rep@example.invalid' }) });
    await f.open('/master-calendar');

    await expect(page.getByRole('button', { name: 'Site Visit' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Job Start' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'AI Block' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Follow-up' })).toBeVisible();
    // Consultant-restricted event types must not appear.
    await expect(page.getByRole('button', { name: 'Material ETA' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Trade Start' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Payment Due' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'PO Sent' })).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('consultant does not see the rep filter dropdown', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'user', email: 'rep@example.invalid' }) });
    await f.open('/master-calendar');

    await expect(page.getByText('All reps', { exact: true })).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('consultant sees the calendar heading', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'user', email: 'rep@example.invalid' }) });
    await f.open('/master-calendar');

    await expect(page.getByRole('heading', { name: 'Master Calendar' })).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Master Calendar — view modes', () => {
  test('switches between month, week, day, and list views', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }) });
    await f.open('/master-calendar');

    await page.getByRole('button', { name: 'week', exact: true }).click();
    await page.getByRole('button', { name: 'day', exact: true }).click();
    await page.getByRole('button', { name: 'list', exact: true }).click();
    await page.getByRole('button', { name: 'month', exact: true }).click();
    // No errors thrown across all four view switches.
    expect(f.errors).toEqual([]);
  });
});