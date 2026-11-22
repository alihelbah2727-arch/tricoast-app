import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Leads — store-to-rep routing configuration (Batch L1).
 *
 * Covers the Routing Rules surface that decides how an inbound lead is auto-
 * assigned: the store table on /lead-automation → Routing Rules (which renders
 * StoreManagement), its search, the Add/Edit store dialog and the create
 * write it issues. Every assertion is against a real string or handler in
 * src/components/leads/StoreManagement.jsx and src/pages/LeadAutomation.jsx.
 *
 * Fully mocked: /api/ is answered in memory, so no production store or lead is
 * ever read or written.
 */

const admin = { role: 'admin' };
const dataAdmin = { role: 'data_admin' };

const rep = {
  id: 'r1',
  email: 'riley@example.invalid',
  full_name: 'Riley Rep',
  role: 'user',
  region: 'Ontario',
};

const store = (id, number, name, extra = {}) => ({
  id,
  store_number: number,
  store_name: name,
  district: 'Ottawa',
  address: '2056 Bank St',
  status: 'Active',
  lead_types: ['Bathroom'],
  representative_emails: ['riley@example.invalid'],
  rep_percentages: [100],
  ...extra,
});

const threeStores = () => [
  store('s1', '7158', 'South Keys'),
  store('s2', '158', 'Barrhaven', { district: 'Nepean', lead_types: ['Kitchen'] }),
  store('s3', '9021', 'Kanata', { status: 'Inactive' }),
];

// Opens /lead-automation and switches to the Routing Rules tab, which renders
// the store routing table.
async function openRouting(page, { user = admin, stores = threeStores() } = {}) {
  const f = await mockApp(page, { user, stores, users: [rep] });
  await f.open('/lead-automation');
  await expect(page.getByRole('heading', { name: 'Lead Automation' })).toBeVisible();
  await page.getByRole('tab', { name: /Routing Rules/ }).click();
  await expect(page.getByRole('heading', { name: 'Stores' })).toBeVisible();
  return f;
}

const searchBox = (page) =>
  page.getByPlaceholder('Search by store #, name, or district...');

test.describe('Lead Automation — tab shell', () => {
  test('renders the Lead Automation heading and subtitle', async ({ page }) => {
    const f = await mockApp(page, { user: admin, stores: threeStores(), users: [rep] });
    await f.open('/lead-automation');

    await expect(page.getByRole('heading', { name: 'Lead Automation' })).toBeVisible();
    await expect(
      page.getByText('Manage rep capacity, time-off, store-to-rep routing, and review potential duplicate leads.')
    ).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('exposes all eight automation tabs', async ({ page }) => {
    const f = await mockApp(page, { user: admin, stores: [], users: [] });
    await f.open('/lead-automation');

    for (const label of [
      'Rep Capacity',
      'Routing Rules',
      'Lead Intake',
      'Bulk Upload',
      'Intake Controls',
      'AI Call Gaps',
      'Duplicates Review',
      'AI Calling',
    ]) {
      await expect(page.getByRole('tab', { name: new RegExp(label) })).toBeVisible();
    }
    expect(f.errors).toEqual([]);
  });

  test('links back to the Leads dashboard', async ({ page }) => {
    const f = await mockApp(page, { user: admin, stores: [], users: [] });
    await f.open('/lead-automation');

    const back = page.getByRole('link', { name: /Go to Leads Dashboard/i });
    await expect(back).toBeVisible();
    await expect(back).toHaveAttribute('href', '/leads');
    expect(f.errors).toEqual([]);
  });

  test('serves data_admin as well as admin', async ({ page }) => {
    const f = await mockApp(page, { user: dataAdmin, stores: threeStores(), users: [rep] });
    await f.open('/lead-automation');

    await expect(page.getByRole('heading', { name: 'Lead Automation' })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Routing Rules/ })).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Routing Rules — store table', () => {
  test('renders the routing explanation', async ({ page }) => {
    const f = await openRouting(page);

    await expect(
      page.getByText(/Each store holds the routing config used to auto-assign inbound leads/i)
    ).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('renders all six routing columns', async ({ page }) => {
    const f = await openRouting(page);
    const table = page.getByRole('table');

    for (const heading of ['Store', 'District', 'Status', 'Lead Types', 'Representatives']) {
      await expect(table.getByRole('columnheader', { name: heading })).toBeVisible();
    }
    expect(await table.getByRole('columnheader').count()).toBe(6);
    expect(f.errors).toEqual([]);
  });

  test('renders seeded stores with number, name and district', async ({ page }) => {
    const f = await openRouting(page);
    const table = page.getByRole('table');

    await expect(table.getByText('7158')).toBeVisible();
    await expect(table.getByText('South Keys')).toBeVisible();
    await expect(table.getByText('Barrhaven')).toBeVisible();
    await expect(table.getByText('Nepean')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('marks an inactive store with the Inactive pill', async ({ page }) => {
    const f = await openRouting(page);
    const table = page.getByRole('table');

    await expect(table.getByText('Inactive')).toBeVisible();
    // The two active stores render the Active pill.
    await expect(table.getByText('Active', { exact: true })).toHaveCount(2);
    expect(f.errors).toEqual([]);
  });

  test('shows the store address under its name', async ({ page }) => {
    const f = await openRouting(page);
    await expect(page.getByRole('table').getByText('2056 Bank St').first()).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('lists the configured lead types per store', async ({ page }) => {
    const f = await openRouting(page);
    const table = page.getByRole('table');

    await expect(table.getByText('Bathroom')).toBeVisible();
    await expect(table.getByText('Kitchen')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('sorts rows by store number', async ({ page }) => {
    const f = await openRouting(page);
    const numbers = await page.getByRole('table').locator('tbody tr td:first-child span.font-mono').allTextContents();

    expect(numbers).toEqual(['158', '7158', '9021']);
    expect(f.errors).toEqual([]);
  });

  test('reads the StoreCatalog entity through the SDK', async ({ page }) => {
    const f = await openRouting(page);

    await expect.poll(() => f.reads.filter((r) => r.entity === 'StoreCatalog').length).toBeGreaterThan(0);
    expect(f.errors).toEqual([]);
  });

  test('shows the empty state when no stores are configured', async ({ page }) => {
    const f = await openRouting(page, { stores: [] });

    await expect(page.getByText('No stores. Add one to start routing leads.')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Routing Rules — search', () => {
  test('narrows the table by store number', async ({ page }) => {
    const f = await openRouting(page);
    await searchBox(page).fill('7158');

    const table = page.getByRole('table');
    await expect(table.getByText('South Keys')).toBeVisible();
    await expect(table.getByText('Barrhaven')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('narrows the table by store name', async ({ page }) => {
    const f = await openRouting(page);
    await searchBox(page).fill('Kanata');

    await expect(page.getByRole('table').getByText('9021')).toBeVisible();
    await expect(page.getByRole('table').getByText('South Keys')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('narrows the table by district', async ({ page }) => {
    const f = await openRouting(page);
    await searchBox(page).fill('Nepean');

    await expect(page.getByRole('table').getByText('Barrhaven')).toBeVisible();
    await expect(page.getByRole('table').getByText('South Keys')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('search is case-insensitive', async ({ page }) => {
    const f = await openRouting(page);
    await searchBox(page).fill('sOuTh kEyS');

    await expect(page.getByRole('table').getByText('7158')).toBeVisible();
    await expect(page.getByRole('table').getByText('Barrhaven')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('shows the empty state for a search that matches nothing', async ({ page }) => {
    const f = await openRouting(page);
    await searchBox(page).fill('no-such-store-zz');

    await expect(page.getByText('No stores. Add one to start routing leads.')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('clearing the search restores every store', async ({ page }) => {
    const f = await openRouting(page);
    await searchBox(page).fill('7158');
    await expect(page.getByRole('table').getByText('Barrhaven')).toHaveCount(0);

    await searchBox(page).fill('');
    await expect(page.getByRole('table').getByText('Barrhaven')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Routing Rules — add store', () => {
  test('opens the Add Store dialog', async ({ page }) => {
    const f = await openRouting(page);
    await page.getByRole('button', { name: 'Add Store' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Add Store')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('renders the routing fields on the new-store form', async ({ page }) => {
    const f = await openRouting(page);
    await page.getByRole('button', { name: 'Add Store' }).click();
    const dialog = page.getByRole('dialog');

    await expect(dialog.getByPlaceholder('e.g. 7158')).toBeVisible();
    await expect(dialog.getByPlaceholder('e.g. 158')).toBeVisible();
    await expect(dialog.getByPlaceholder('e.g. 2056 Bank St')).toBeVisible();
    await expect(dialog.getByPlaceholder('All types (leave empty to accept any)')).toBeVisible();
    await expect(dialog.getByPlaceholder('Select reps…')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('closing the dialog writes nothing', async ({ page }) => {
    const f = await openRouting(page);
    await page.getByRole('button', { name: 'Add Store' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByPlaceholder('e.g. 7158').fill('9001');

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    expect(f.writes.filter((w) => w.entity === 'StoreCatalog')).toEqual([]);
    expect(f.errors).toEqual([]);
  });

  test('creates a StoreCatalog record with the typed routing values', async ({ page }) => {
    const f = await openRouting(page);
    await page.getByRole('button', { name: 'Add Store' }).click();
    const dialog = page.getByRole('dialog');

    await dialog.getByPlaceholder('e.g. 7158').fill('9001');
    await dialog.getByPlaceholder('e.g. 158').fill('Ottawa');
    await dialog.getByRole('button', { name: 'Add Store' }).click();

    const write = await f.waitForWrite(
      (w) => w.entity === 'StoreCatalog' && w.method === 'POST' && w.body?.store_number === '9001'
    );
    expect(write.body.district).toBe('Ottawa');
    expect(write.body.status).toBe('Active');
    expect(f.errors).toEqual([]);
  });

  test('the new store row appears in the table after saving', async ({ page }) => {
    const f = await openRouting(page);
    await page.getByRole('button', { name: 'Add Store' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByPlaceholder('e.g. 7158').fill('9001');
    await dialog.getByRole('button', { name: 'Add Store' }).click();

    await f.waitForWrite((w) => w.entity === 'StoreCatalog' && w.method === 'POST');
    await expect(page.getByRole('table').getByText('9001')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('offers the configured reps in the Representatives picker', async ({ page }) => {
    const f = await openRouting(page);
    await page.getByRole('button', { name: 'Add Store' }).click();
    const dialog = page.getByRole('dialog');

    await dialog.getByPlaceholder('Select reps…').click();
    await expect(page.getByText('Riley Rep')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Routing Rules — edit and delete', () => {
  test('opens the Edit dialog pre-filled with the store values', async ({ page }) => {
    const f = await openRouting(page);
    const row = page.getByRole('table').locator('tbody tr').filter({ hasText: '7158' });
    await row.getByRole('button', { name: 'Edit' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Edit Store')).toBeVisible();
    await expect(dialog.getByPlaceholder('e.g. 7158')).toHaveValue('7158');
    expect(f.errors).toEqual([]);
  });

  test('saving an edit updates the StoreCatalog record', async ({ page }) => {
    const f = await openRouting(page);
    const row = page.getByRole('table').locator('tbody tr').filter({ hasText: '7158' });
    await row.getByRole('button', { name: 'Edit' }).click();

    const dialog = page.getByRole('dialog');
    await dialog.getByPlaceholder('e.g. 158').fill('Gloucester');
    await dialog.getByRole('button', { name: 'Save Changes' }).click();

    const write = await f.waitForWrite(
      (w) => w.entity === 'StoreCatalog' && w.method === 'PUT' && w.body?.district === 'Gloucester'
    );
    expect(write.suffix).toBe('s1');
    expect(f.errors).toEqual([]);
  });

  test('deleting a store asks for confirmation and issues the delete', async ({ page }) => {
    const f = await openRouting(page);
    page.on('dialog', (d) => d.accept());

    const row = page.getByRole('table').locator('tbody tr').filter({ hasText: '9021' });
    await row.getByRole('button', { name: 'Delete' }).click();

    await f.waitForWrite((w) => w.entity === 'StoreCatalog' && w.method === 'DELETE' && w.suffix === 's3');
    expect(f.errors).toEqual([]);
  });

  test('cancelling the delete confirmation leaves the store in place', async ({ page }) => {
    const f = await openRouting(page);
    page.on('dialog', (d) => d.dismiss());

    const row = page.getByRole('table').locator('tbody tr').filter({ hasText: '9021' });
    await row.getByRole('button', { name: 'Delete' }).click();

    await expect(row).toBeVisible();
    expect(f.writes.filter((w) => w.entity === 'StoreCatalog' && w.method === 'DELETE')).toEqual([]);
    expect(f.errors).toEqual([]);
  });
});