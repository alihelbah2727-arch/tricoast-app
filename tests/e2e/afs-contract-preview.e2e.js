import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * AFS contract document rendering (Contracts regression).
 *
 * The AFS add-on preview renders the exact contract HTML that is sent for
 * signature. Two rules must hold and are pinned here:
 *   - a service adjustment shows Quantity / Description / New Price / Amount
 *   - when afs_pricing_visible is false the service adjustment drops its price
 *     columns, while material adjustments keep theirs
 *
 * Fully mocked against the real build; no production record is read or written.
 */

const PARENT = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const CHILD = 'bbbbbbbbbbbbbbbbbbbbbbbb';

const afsQuote = (extra = {}) => ({
  id: CHILD,
  parent_quote_id: PARENT,
  customer_name: 'Alice Fixture',
  customer_email: 'alice@example.invalid',
  customer_phone: '4165550100',
  quote_number: 'TC-AFS-9',
  renovation_type: 'AFS Add-on',
  status: 'Sold',
  is_active: true,
  region: 'Ontario',
  sales_rep_name: 'Fixture Admin',
  sales_rep_email: 'fixture@example.invalid',
  quote_date: '2026-10-01',
  tax_rate: 13,
  subtotal: 250,
  tax_amount: 32.5,
  total: 282.5,
  created_date: '2026-10-01T01:00:00Z',
  updated_date: '2026-10-01T01:00:00Z',
  ...extra,
});

const serviceAdjustment = (extra = {}) => ({
  id: 'sl-afs-1',
  quote_id: CHILD,
  service_type: 'AFS Service Adjustment',
  line_item_name: 'Tile upgrade',
  description: 'Upgraded to porcelain tile',
  quantity: 1,
  unit_price: 250,
  total_price: 250,
  approved_unit_price: 250,
  is_custom: false,
  is_optional: false,
  approval_status: 'Approved',
  ...extra,
});

const materialAdjustment = (extra = {}) => ({
  id: 'ml-afs-1',
  quote_id: CHILD,
  material_name: 'Shower valve',
  category: 'AFS Adjustment',
  quantity: 1,
  unit_price: 180,
  total_price: 180,
  approved_unit_price: 180,
  ...extra,
});

const openContractFrame = async (page) => {
  const frame = page.frameLocator('iframe[title^="AFS contract preview"]');
  await expect(frame.locator('body')).toBeVisible();
  return frame;
};

test.describe('AFS contract — adjustment tables', () => {
  test('a service adjustment shows its description and price columns', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [afsQuote()],
      serviceLineItems: [serviceAdjustment()],
    });
    await f.open('/quote-preview/' + CHILD);

    const frame = await openContractFrame(page);
    const body = await frame.locator('body').innerText();
    expect(body).toContain('SERVICE LINE CHANGES / ADD-ONS');
    expect(body).toContain('Tile upgrade');
    expect(body).toContain('New Price');
    expect(f.errors).toEqual([]);
  });

  test('hiding service pricing removes the price columns but keeps the rows', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [afsQuote({ afs_pricing_visible: false })],
      serviceLineItems: [serviceAdjustment()],
    });
    await f.open('/quote-preview/' + CHILD);

    const frame = await openContractFrame(page);
    const body = await frame.locator('body').innerText();
    expect(body).toContain('SERVICE LINE CHANGES / ADD-ONS');
    expect(body).toContain('Tile upgrade');
    expect(body).not.toContain('New Price');
    expect(f.errors).toEqual([]);
  });

  test('material adjustments keep their pricing even when service pricing is hidden', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [afsQuote({ afs_pricing_visible: false })],
      serviceLineItems: [serviceAdjustment()],
      materialLineItems: [materialAdjustment()],
    });
    await f.open('/quote-preview/' + CHILD);

    const frame = await openContractFrame(page);
    const body = await frame.locator('body').innerText();
    expect(body).toContain('MATERIAL CHANGES / ADD-ONS');
    expect(body).toContain('Shower valve');
    expect(body).toContain('New Price');
    expect(f.errors).toEqual([]);
  });
});