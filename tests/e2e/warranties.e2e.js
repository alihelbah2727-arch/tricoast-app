import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Warranties (src/pages/Warranties.jsx).
 *
 * A warranty card carries its status badge, warranty type, quote number,
 * customer, address and renovation type, plus the start / expiry dates when
 * present. Status filters are the four lifecycle states (Active, Claimed,
 * Expired, Void); search matches customer name or quote number only.
 *
 * The create form cannot be submitted until it has a customer name AND a
 * classification, and a new warranty gets an auto-assigned WC- claim number.
 *
 * Fully mocked — no production record is read or written.
 */

const ADMIN = {
  id: 'wr-admin',
  email: 'admin@example.invalid',
  full_name: 'Warranty Admin',
  role: 'admin',
  passcode_verified: true,
  region: 'Ontario',
  first_sign_in_date: '2026-01-01',
};

const warranty = (id, extra = {}) => ({
  id,
  customer_name: `Customer ${id}`,
  quote_number: `TC-${id}`,
  customer_address: '12 Test Street',
  customer_phone: '4165550000',
  customer_email: `w${id}@example.invalid`,
  renovation_type: '3PC Bathroom',
  warranty_type: 'Workmanship',
  status: 'Active',
  start_date: '2026-10-01',
  end_date: '',
  claim_title: '',
  claim_number: '',
  claim_category: 'Unassigned',
  claim_priority: 'Low',
  classification: 'Workmanship Issue',
  show_client: true,
  created_date: '2026-10-01T01:00:00Z',
  ...extra,
});

async function open(page, warranties) {
  const app = await mockApp(page, {
    user: ADMIN,
    db: { Warranty: warranties },
  });
  await app.open('/warranties');
  return app;
}

const search = (page) => page.getByPlaceholder('Search by customer or quote number...');

test.describe('warranties — list', () => {
  test('renders the heading, subtitle and the New Warranty action', async ({ page }) => {
    await open(page, [warranty('w1')]);
    await expect(page.getByRole('heading', { name: 'Warranties' })).toBeVisible();
    await expect(page.getByText('Manage customer warranties and claims')).toBeVisible();
    await expect(page.getByRole('button', { name: 'New Warranty' })).toBeVisible();
  });

  test('prints the customer, status badge, warranty type and quote number', async ({ page }) => {
    await open(page, [warranty('w1', { customer_name: 'Dana Client', quote_number: 'TC-900', status: 'Active', warranty_type: 'Materials' })]);
    await expect(page.getByText('Dana Client')).toBeVisible();
    await expect(page.getByText('Active', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Materials', { exact: true })).toBeVisible();
    await expect(page.getByText('TC-900')).toBeVisible();
  });

  test('prints the project address and renovation type', async ({ page }) => {
    await open(page, [warranty('w1', { customer_address: '88 Maple Ave', renovation_type: 'Full Kitchen Renovation' })]);
    await expect(page.getByText('88 Maple Ave')).toBeVisible();
    await expect(page.getByText('Full Kitchen Renovation')).toBeVisible();
  });

  test('prints the start and expiry dates when both are set', async ({ page }) => {
    await open(page, [warranty('w1', { start_date: '2026-10-01', end_date: '2027-10-01' })]);
    await expect(page.getByText('Start: Oct 1, 2026')).toBeVisible();
    await expect(page.getByText('Expires: Oct 1, 2027')).toBeVisible();
  });

  test('omits the dates when the warranty has none', async ({ page }) => {
    await open(page, [warranty('w1', { start_date: '', end_date: '' })]);
    await expect(page.getByText('Start:')).toHaveCount(0);
  });

  test('renders one card per warranty', async ({ page }) => {
    await open(page, [warranty('w1'), warranty('w2'), warranty('w3')]);
    await expect(page.getByText('Customer w1')).toBeVisible();
    await expect(page.getByText('Customer w2')).toBeVisible();
    await expect(page.getByText('Customer w3')).toBeVisible();
  });

  test('shows the empty state with no warranties', async ({ page }) => {
    await open(page, []);
    await expect(page.getByText('No warranties found')).toBeVisible();
  });
});

test.describe('warranties — filtering', () => {
  test('narrows the list to one status', async ({ page }) => {
    await open(page, [
      warranty('w1', { customer_name: 'Active Client', status: 'Active' }),
      warranty('w2', { customer_name: 'Claimed Client', status: 'Claimed' }),
    ]);
    await page.getByRole('button', { name: 'Claimed', exact: true }).click();
    await expect(page.getByText('Claimed Client')).toBeVisible();
    await expect(page.getByText('Active Client')).toHaveCount(0);
  });

  test('returns every warranty on the All filter', async ({ page }) => {
    await open(page, [
      warranty('w1', { customer_name: 'Active Client', status: 'Active' }),
      warranty('w2', { customer_name: 'Void Client', status: 'Void' }),
    ]);
    await page.getByRole('button', { name: 'Void', exact: true }).click();
    await expect(page.getByText('Active Client')).toHaveCount(0);
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await expect(page.getByText('Active Client')).toBeVisible();
    await expect(page.getByText('Void Client')).toBeVisible();
  });

  test('finds a warranty by customer name', async ({ page }) => {
    await open(page, [
      warranty('w1', { customer_name: 'Dana Client' }),
      warranty('w2', { customer_name: 'Lee Client' }),
    ]);
    await search(page).fill('Lee');
    await expect(page.getByText('Lee Client')).toBeVisible();
    await expect(page.getByText('Dana Client')).toHaveCount(0);
  });

  test('finds a warranty by quote number', async ({ page }) => {
    await open(page, [
      warranty('w1', { customer_name: 'Dana Client', quote_number: 'TC-111' }),
      warranty('w2', { customer_name: 'Lee Client', quote_number: 'TC-222' }),
    ]);
    await search(page).fill('TC-222');
    await expect(page.getByText('Lee Client')).toBeVisible();
    await expect(page.getByText('Dana Client')).toHaveCount(0);
  });

  test('shows the empty state when a search matches nothing', async ({ page }) => {
    await open(page, [warranty('w1')]);
    await search(page).fill('zzz-no-match');
    await expect(page.getByText('No warranties found')).toBeVisible();
  });
});

test.describe('warranties — form', () => {
  test('opens the New Warranty dialog', async ({ page }) => {
    await open(page, []);
    await page.getByRole('button', { name: 'New Warranty' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('New Warranty')).toBeVisible();
    await expect(dialog.getByPlaceholder('Customer full name')).toBeVisible();
  });

  test('keeps Create disabled until a customer name and classification are set', async ({ page }) => {
    await open(page, []);
    await page.getByRole('button', { name: 'New Warranty' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Create Warranty' })).toBeDisabled();
    await dialog.getByPlaceholder('Customer full name').fill('New Client');
    await expect(dialog.getByRole('button', { name: 'Create Warranty' })).toBeDisabled();
    await dialog.locator('button:has-text("Please Select one")').click();
    await page.getByRole('option', { name: 'Workmanship Issue', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Create Warranty' })).toBeEnabled();
  });

  test('creates a warranty with an auto-assigned claim number', async ({ page }) => {
    const app = await mockApp(page, { user: ADMIN, db: { Warranty: [] } });
    await app.open('/warranties');
    await page.getByRole('button', { name: 'New Warranty' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByPlaceholder('Customer full name').fill('Brenda New');
    await dialog.locator('button:has-text("Please Select one")').click();
    await page.getByRole('option', { name: 'Installation Error', exact: true }).click();
    await dialog.getByRole('button', { name: 'Create Warranty' }).click();

    const write = await app.waitForWrite((w) => w.entity === 'Warranty' && w.method === 'POST');
    expect(write.body.customer_name).toBe('Brenda New');
    expect(write.body.classification).toBe('Installation Error');
    expect(write.body.claim_number).toMatch(/^WC-\d{6}$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('closes the dialog on Cancel without writing', async ({ page }) => {
    const app = await mockApp(page, { user: ADMIN, db: { Warranty: [] } });
    await app.open('/warranties');
    await page.getByRole('button', { name: 'New Warranty' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(app.writes.filter((w) => w.entity === 'Warranty')).toHaveLength(0);
  });

  test('opens an existing warranty for editing with its values filled in', async ({ page }) => {
    await open(page, [warranty('w1', { customer_name: 'Dana Client', quote_number: 'TC-900' })]);
    await page.getByText('Dana Client').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Edit Warranty')).toBeVisible();
    await expect(dialog.getByPlaceholder('Customer full name')).toHaveValue('Dana Client');
    await expect(dialog.getByPlaceholder('Auto-filled from quote, or type manually')).toHaveValue('TC-900');
  });

  test('reveals the claim fields once a warranty is Claimed', async ({ page }) => {
    await open(page, [warranty('w1', { customer_name: 'Claimed Client', status: 'Claimed' })]);
    await page.getByText('Claimed Client').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Claim Date')).toBeVisible();
    await expect(dialog.getByText('Claim Description')).toBeVisible();
    await expect(dialog.getByPlaceholder('Who resolved this claim?')).toBeVisible();
  });
});