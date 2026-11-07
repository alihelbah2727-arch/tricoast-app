import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * AFS add-on entry points on the Quote Builder (Quotes / AFS regression).
 *
 * Covers the three ways the AFS configurator is reached and the one route that
 * must never show the builder:
 *   - the "Material AFS Add-On" toolbar action (Sold parent quotes only)
 *   - the ?afs=1 deep link that auto-opens the side panel
 *   - "Configure AFS" inside the panel opening the configurator
 *   - /quote/:id for an AFS add-on child redirecting to its preview
 *
 * Fully mocked against the real build; no production record is read or written.
 */

const PARENT = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const CHILD = 'bbbbbbbbbbbbbbbbbbbbbbbb';

const quote = (id, extra = {}) => ({
  id,
  customer_name: 'Alice Fixture',
  customer_email: 'alice@example.invalid',
  customer_phone: '4165550100',
  quote_number: 'TC-AFS-1',
  renovation_type: '3PC Bathroom',
  status: 'Sold',
  is_active: true,
  region: 'Ontario',
  sales_rep_name: 'Fixture Admin',
  sales_rep_email: 'fixture@example.invalid',
  store_number: '7001',
  quote_date: '2026-10-01',
  tax_rate: 13,
  subtotal: 1000,
  total: 1130,
  created_date: '2026-10-01T01:00:00Z',
  updated_date: '2026-10-01T01:00:00Z',
  ...extra,
});

const materialLines = [
  { id: 'ml1', quote_id: PARENT, material_name: 'Vanity 30in', quantity: 1, unit_price: 400, total_price: 400 },
];

test.describe('AFS — builder entry points', () => {
  test('a New quote does not offer the Material AFS Add-On action', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote(PARENT, { status: 'New' })],
      materialLineItems: materialLines,
    });
    await f.open('/quote/' + PARENT);

    await expect(page.locator('[data-tour="save-quote-btn"]').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Material AFS Add-On' })).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('a Sold quote offers Material AFS Add-On and it opens the AFS panel', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote(PARENT)],
      materialLineItems: materialLines,
    });
    await f.open('/quote/' + PARENT);

    const action = page.getByRole('button', { name: 'Material AFS Add-On' });
    await expect(action).toBeVisible();
    await action.click();

    await expect(page.getByText('AFS Summary', { exact: true })).toBeVisible();
    await expect(page.getByText('No AFS adjustments yet', { exact: false })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('the ?afs=1 deep link opens the AFS panel without a click', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote(PARENT)],
      materialLineItems: materialLines,
    });
    await f.open('/quote/' + PARENT + '?afs=1');

    await expect(page.getByText('AFS Summary', { exact: true })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('Configure AFS opens the AFS Add-on Configurator', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote(PARENT)],
      materialLineItems: materialLines,
    });
    await f.open('/quote/' + PARENT + '?afs=1');

    await page.getByRole('button', { name: 'Configure AFS' }).click();

    await expect(page.getByText('AFS Add-on Configurator', { exact: true })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('an AFS add-on quote opened in the builder is redirected to its preview', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [
        quote(PARENT),
        quote(CHILD, { parent_quote_id: PARENT, renovation_type: 'AFS Add-on', quote_number: 'TC-AFS-2' }),
      ],
    });
    await f.open('/quote/' + CHILD);

    await expect(page).toHaveURL(new RegExp('/quote-preview/' + CHILD));
    expect(f.errors).toEqual([]);
  });
});