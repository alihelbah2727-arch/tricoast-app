import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Scheduling hub — header, quick views, search and district scoping (Batch S4).
 *
 * /scheduling renders SchedulingTreeHub. Everything asserted here is a real
 * string or handler in that component or in SchedulingTreeFilters /
 * SchedulingHubHeader / SchedulingTree:
 *   - the header title, subtitle and the live "<n> on the tree" counter
 *   - the six quick-view chips and their "<n> jobs" match counter
 *   - the search box narrowing the tree, and its empty state
 *   - the district scoping block that only a scheduling / data_admin user with
 *     assigned districts sees ("Your Districts" → "Select Districts" / "Hide")
 *
 * Fully mocked: the Quote read is answered in memory, so no production job is
 * touched.
 */

const admin = { role: 'admin' };
const scheduler = {
  id: 'sch1',
  email: 'lori@example.invalid',
  full_name: 'Lori Scheduler',
  role: 'scheduling',
  region: 'Ontario',
  assigned_districts: ['Ottawa', 'Nepean'],
};

// One sold job, shaped the way the hub reads it.
const sold = (id, name, extra = {}) => ({
  id,
  quote_number: 'Q' + id,
  customer_name: name,
  customer_address: '1 Front St',
  customer_city: 'Ottawa',
  district: 'Ottawa',
  region: 'Ontario',
  status: 'Sold',
  renovation_type: '4 Piece Bathroom',
  sales_rep_name: 'Sam Seller',
  sold_date: '2026-10-01',
  job_start_date: '2026-12-01',
  trade_start_dates: {},
  trade_contractors: {},
  is_deleted: false,
  total: 12000,
  ...extra,
});

const threeJobs = () => [
  sold('q1', 'Alice Anderson'),
  sold('q2', 'Bob Brooks', { quote_number: 'Q1002' }),
  sold('q3', 'Cara Chen', { quote_number: 'Q1003' }),
];

async function openHub(page, { user = admin, quotes = threeJobs() } = {}) {
  const f = await mockApp(page, { user, quotes });
  await f.open('/scheduling');
  await expect(page.getByRole('heading', { name: 'Scheduling' })).toBeVisible();
  return f;
}

const searchBox = (page) => page.getByPlaceholder('Search customer, quote #, address, type…');

test.describe('Scheduling hub — header', () => {
  test('renders the hub title and subtitle', async ({ page }) => {
    const f = await openHub(page);

    await expect(page.getByRole('heading', { name: 'Scheduling' })).toBeVisible();
    await expect(page.getByText('Every job, every trade, every date — in one tree.')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('reports how many jobs are on the tree', async ({ page }) => {
    const f = await openHub(page);
    await expect(page.getByText('3 on the tree')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('shows a zero count when there are no sold jobs', async ({ page }) => {
    const f = await openHub(page, { quotes: [] });
    await expect(page.getByText('0 on the tree')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('reads only sold / signed jobs from the Quote entity', async ({ page }) => {
    const f = await openHub(page);

    await expect.poll(() => f.reads.filter((r) => r.entity === 'Quote').length).toBeGreaterThan(0);
    const quoteRead = f.reads.find((r) => r.entity === 'Quote' && r.q?.status?.$in);
    expect(quoteRead.q.status.$in).toContain('Sold');
    expect(quoteRead.q.status.$in).toContain('Sold Paid in Full');
    expect(f.errors).toEqual([]);
  });
});

test.describe('Scheduling hub — quick views', () => {
  test('renders all six quick-view chips', async ({ page }) => {
    const f = await openHub(page);

    for (const label of [
      'Needs Action',
      'Ready to Schedule',
      'Conflicts',
      'Unassigned Trades',
      'Overdue',
      'Scope Changed',
    ]) {
      await expect(page.getByRole('button', { name: label })).toBeVisible();
    }
    expect(f.errors).toEqual([]);
  });

  test('shows the matching job counter before any chip is chosen', async ({ page }) => {
    const f = await openHub(page);
    await expect(page.getByText('3 jobs', { exact: true })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('selecting a quick view reveals Clear all', async ({ page }) => {
    const f = await openHub(page);
    await expect(page.getByText('Clear all')).toHaveCount(0);

    await page.getByRole('button', { name: 'Needs Action' }).click();
    await expect(page.getByRole('button', { name: /Clear all/ })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('clicking the active quick view again clears it', async ({ page }) => {
    const f = await openHub(page);
    const chip = page.getByRole('button', { name: 'Conflicts' });

    await chip.click();
    await expect(page.getByRole('button', { name: /Clear all/ })).toBeVisible();

    await chip.click();
    await expect(page.getByRole('button', { name: /Clear all/ })).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('Clear all restores the full match count', async ({ page }) => {
    const f = await openHub(page);
    await page.getByRole('button', { name: 'Conflicts' }).click();
    await page.getByRole('button', { name: /Clear all/ }).click();

    await expect(page.getByText('3 jobs', { exact: true })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('renders the project manager and subcontractor pickers', async ({ page }) => {
    const f = await openHub(page);

    await expect(page.getByText('All Project Managers')).toBeVisible();
    await expect(page.getByText('All Consultants')).toBeVisible();
    await expect(page.getByText('All Subcontractors')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Scheduling hub — search', () => {
  test('narrows the tree by customer name', async ({ page }) => {
    const f = await openHub(page);
    await searchBox(page).fill('Bob Brooks');

    await expect(page.getByText('1 on the tree')).toBeVisible();
    await expect(page.getByText('1 job', { exact: true })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('narrows the tree by quote number', async ({ page }) => {
    const f = await openHub(page);
    await searchBox(page).fill('Q1003');

    await expect(page.getByText('1 on the tree')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('narrows the tree by address', async ({ page }) => {
    const f = await openHub(page);
    await searchBox(page).fill('1 Front St');

    await expect(page.getByText('3 on the tree')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('shows the empty state when nothing matches', async ({ page }) => {
    const f = await openHub(page);
    await searchBox(page).fill('no-such-customer-zz');

    await expect(page.getByText('0 on the tree')).toBeVisible();
    await expect(page.getByText('No jobs match the current filters.')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('clearing the search restores the full tree', async ({ page }) => {
    const f = await openHub(page);
    await searchBox(page).fill('Cara Chen');
    await expect(page.getByText('1 on the tree')).toBeVisible();

    await searchBox(page).fill('');
    await expect(page.getByText('3 on the tree')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('an empty tree shows the no-match message', async ({ page }) => {
    const f = await openHub(page, { quotes: [] });
    await expect(page.getByText('No jobs match the current filters.')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Scheduling hub — district scoping', () => {
  test('a scheduler with assigned districts sees the district block', async ({ page }) => {
    const f = await openHub(page, { user: scheduler });

    await expect(page.getByText('Your Districts')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Select Districts' })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('the district chips list the assigned districts', async ({ page }) => {
    const f = await openHub(page, { user: scheduler });
    await page.getByRole('button', { name: 'Select Districts' }).click();

    await expect(page.getByRole('button', { name: 'Ottawa' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nepean' })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('the district block toggles between Select and Hide', async ({ page }) => {
    const f = await openHub(page, { user: scheduler });
    await page.getByRole('button', { name: 'Select Districts' }).click();
    await expect(page.getByRole('button', { name: 'Hide' })).toBeVisible();

    await page.getByRole('button', { name: 'Hide' }).click();
    await expect(page.getByRole('button', { name: 'Select Districts' })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('an admin without assigned districts does not see the block', async ({ page }) => {
    const f = await openHub(page);
    await expect(page.getByText('Your Districts')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('a scheduler with no assigned districts does not see the block', async ({ page }) => {
    const f = await openHub(page, { user: { ...scheduler, assigned_districts: [] } });
    await expect(page.getByText('Your Districts')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('data_admin is scoped like a scheduler', async ({ page }) => {
    const f = await openHub(page, { user: { ...scheduler, role: 'data_admin' } });
    await expect(page.getByText('Your Districts')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});