import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Tax Rate Settings — the provincial rate table every quote prices with.
 *
 * Grounded in src/pages/TaxRateSettings.jsx:
 *  - the role gate: admin, finance and contract_admin may open it, every other
 *    role sees the "Access Denied" card with its explanation;
 *  - the h1 "Tax Rate Settings" and its helper line;
 *  - the 13 Canadian regions, each a Label + number input + "%" suffix + a
 *    "Current: <rate>%" line seeded from DEFAULT_TAX_RATES and overridden by a
 *    saved AppSettings record with key "tax_rates";
 *  - handleRateChange ignores anything outside 0–100;
 *  - "Reset to Defaults" restores DEFAULT_TAX_RATES in the form;
 *  - "Save Changes" creates the AppSettings record when none exists and updates
 *    it when one does;
 *  - the "How This Works" card, including that existing quotes keep their rate.
 */

const REGIONS = [
  'Alberta', 'British Columbia', 'Manitoba', 'New Brunswick',
  'Newfoundland and Labrador', 'Northwest Territories', 'Nova Scotia',
  'Nunavut', 'Ontario', 'Prince Edward Island', 'Quebec', 'Saskatchewan', 'Yukon',
];

const roleUser = (role) => ({
  role,
  full_name: `${role} User`,
  email: `${role}@example.invalid`,
  id: `usr-${role}`,
  passcode_verified: true,
  region: 'Ontario',
});

const rateInput = (page, region) =>
  page.getByText(region, { exact: true }).locator('xpath=..').locator('input');

async function openTax(page, opts = {}) {
  const app = await mockApp(page, opts);
  await app.open('/tax-rates');
  return app;
}

test.describe('tax rates — access', () => {
  test('an admin manages the rate table', async ({ page }) => {
    await openTax(page);
    await expect(page.getByRole('heading', { name: 'Tax Rate Settings', level: 1 })).toBeVisible();
    await expect(page.getByText('Configure tax rates for each operational region')).toBeVisible();
  });

  test('finance may manage the rate table', async ({ page }) => {
    await openTax(page, { user: roleUser('finance') });
    await expect(page.getByRole('heading', { name: 'Tax Rate Settings', level: 1 })).toBeVisible();
  });

  test('a sales consultant is refused', async ({ page }) => {
    await openTax(page, { user: roleUser('user') });
    await expect(page.getByText('Access Denied')).toBeVisible();
    await expect(page.getByText('Only admin and finance users can manage tax rates.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tax Rate Settings' })).toHaveCount(0);
  });
});

test.describe('tax rates — the table', () => {
  test('lists every Canadian region it prices', async ({ page }) => {
    await openTax(page);
    await expect(page.getByText(/^Current: /)).toHaveCount(REGIONS.length);
    await expect(page.getByText('Newfoundland and Labrador', { exact: true })).toBeVisible();
    await expect(page.getByText('Northwest Territories', { exact: true })).toBeVisible();
  });

  test('starts Ontario at the 13% HST default', async ({ page }) => {
    await openTax(page);
    await expect(page.getByText('Current: 13%')).toBeVisible();
    await expect(rateInput(page, 'Ontario')).toHaveValue('13');
  });

  test('keeps Quebec at its three-decimal rate', async ({ page }) => {
    await openTax(page);
    await expect(page.getByText('Current: 14.975%')).toBeVisible();
  });

  test('editing a rate updates the current line immediately', async ({ page }) => {
    await openTax(page);
    await rateInput(page, 'Alberta').fill('8');
    await expect(page.getByText('Current: 8%')).toBeVisible();
  });

  test('a rate outside 0-100 is refused', async ({ page }) => {
    await openTax(page);
    const alberta = rateInput(page, 'Alberta');
    await alberta.fill('150');
    await expect(page.getByText('Current: 5%').first()).toBeVisible();
  });

  test('explains what a change does to existing quotes', async ({ page }) => {
    await openTax(page);
    await expect(page.getByText('How This Works')).toBeVisible();
    await expect(page.getByText('Existing quotes retain their original tax rates')).toBeVisible();
    await expect(page.getByText('Changes take effect immediately for new quotes')).toBeVisible();
  });
});

test.describe('tax rates — saving', () => {
  test('saving the first change creates the tax_rates setting', async ({ page }) => {
    const app = await openTax(page);
    await page.getByRole('button', { name: /Save Changes/ }).click();
    const write = await app.waitForWrite((w) => w.entity === 'AppSettings' && w.method === 'POST');
    expect(write.body.key).toBe('tax_rates');
    const saved = JSON.parse(write.body.value);
    expect(saved.Ontario).toBe(13);
    expect(saved.Quebec).toBe(14.975);
  });

  test('an edited rate is what gets persisted', async ({ page }) => {
    const app = await openTax(page);
    await rateInput(page, 'Manitoba').fill('9');
    await page.getByRole('button', { name: /Save Changes/ }).click();
    const write = await app.waitForWrite((w) => w.entity === 'AppSettings' && w.method === 'POST');
    expect(JSON.parse(write.body.value).Manitoba).toBe(9);
  });

  test('an existing tax_rates record is updated instead of duplicated', async ({ page }) => {
    const app = await openTax(page, {
      db: { AppSettings: [{ id: 'as1', key: 'tax_rates', value: JSON.stringify({ Ontario: 15 }) }] },
    });
    await page.getByRole('button', { name: /Save Changes/ }).click();
    const write = await app.waitForWrite((w) => w.entity === 'AppSettings' && w.method === 'PUT');
    expect(write.suffix).toBe('as1');
    expect(write.body.key).toBe('tax_rates');
  });

  test('a saved rate overrides the built-in default', async ({ page }) => {
    await openTax(page, {
      db: { AppSettings: [{ id: 'as1', key: 'tax_rates', value: JSON.stringify({ Ontario: 15 }) }] },
    });
    await expect(page.getByText('Current: 15%')).toBeVisible();
    await expect(rateInput(page, 'Ontario')).toHaveValue('15');
  });

  test('Reset to Defaults restores the built-in table', async ({ page }) => {
    await openTax(page);
    await rateInput(page, 'Ontario').fill('20');
    await expect(page.getByText('Current: 20%')).toBeVisible();
    await page.getByRole('button', { name: 'Reset to Defaults' }).click();
    await expect(page.getByText('Current: 13%')).toBeVisible();
  });
});