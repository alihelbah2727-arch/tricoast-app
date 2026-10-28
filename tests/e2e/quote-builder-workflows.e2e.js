import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Quote Builder — core section rendering and field population (Batch 2).
 *
 * Fully mocked against the real build. Verifies the Quote Builder renders its
 * services and materials sections, populates customer fields from the record,
 * shows the quote number in the details card, and isolates data between two
 * opened quotes. Reuses the proven data-tour selectors from the persistence
 * suite. No production record is read or written.
 */

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb';

const quote = (id, name, extra = {}) => ({
  id,
  customer_name: name,
  customer_email: name.toLowerCase() + '@example.invalid',
  customer_phone: '4165550100',
  customer_id: 'dddddddddddddddddddddddd',
  quote_number: 'TC-FIX-' + id.toUpperCase(),
  renovation_type: '3PC Bathroom',
  status: 'New',
  is_active: true,
  region: 'Ontario',
  sales_rep_name: 'Fixture Admin',
  sales_rep_email: 'fixture@example.invalid',
  store_number: '7001',
  store_name: 'Fixture Store',
  district: 'GTA',
  lead_id: 'eeeeeeeeeeeeeeeeeeeeeeee',
  quote_date: '2026-10-23',
  created_date: '2026-10-23T01:00:00Z',
  updated_date: '2026-10-23T01:00:00Z',
  tax_rate: 13,
  subtotal: 1000,
  total: 1130,
  ...extra,
});

const emailInput = (page) => page.locator('[data-tour="customer-section"] input[type="email"]');
const phoneInput = (page) => page.locator('[data-tour="customer-section"] input[placeholder="(555) 555-5555"]');

test.describe('Quote Builder — section rendering', () => {
  test('renders the services section with a seeded service line item', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote(A, 'Alice')],
      serviceLineItems: [{ id: 'sl1', quote_id: A, service_type: 'Plumbing', line_item_name: 'Tub rough-in', quantity: 1, unit_price: 500, total_price: 500, is_optional: false, approval_status: 'Approved' }],
    });
    await f.open('/quote/' + A);

    await expect(page.locator('[data-tour="services-section"]')).toBeVisible();
    await expect(page.getByText('Tub rough-in', { exact: false }).first()).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('renders the materials section card', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote(A, 'Alice')],
      materialLineItems: [{ id: 'ml1', quote_id: A, material_name: 'Test Vanity', quantity: 1, unit_price: 300, total_price: 300 }],
    });
    await f.open('/quote/' + A);

    await expect(page.locator('[data-tour="materials-section"]')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('customer email and phone are populated from the quote record', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote(A, 'Alice')] });
    await f.open('/quote/' + A);

    await expect(emailInput(page)).toHaveValue('alice@example.invalid');
    await expect(phoneInput(page)).toHaveValue('4165550100');
    expect(f.errors).toEqual([]);
  });

  test('the quote details card shows the quote number', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote(A, 'Alice')] });
    await f.open('/quote/' + A);

    await expect(page.locator('[data-tour="quote-details"]')).toBeVisible();
    await expect(page.getByText('TC-FIX-' + A.toUpperCase(), { exact: false }).first()).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('the save button is present in the builder', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote(A, 'Alice')] });
    await f.open('/quote/' + A);

    await expect(page.locator('[data-tour="save-quote-btn"]')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Quote Builder — quote isolation', () => {
  test('opening a second quote shows that quote customer email, not the first', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote(A, 'Alice'), quote(B, 'Bob', { customer_email: 'bob@example.invalid', customer_phone: '4165550200' })],
      serviceLineItems: [
        { id: 'sl1', quote_id: A, service_type: 'Plumbing', line_item_name: 'Alice Service', quantity: 1, unit_price: 500, total_price: 500, is_optional: false, approval_status: 'Approved' },
        { id: 'sl2', quote_id: B, service_type: 'Plumbing', line_item_name: 'Bob Service', quantity: 1, unit_price: 500, total_price: 500, is_optional: false, approval_status: 'Approved' },
      ],
    });
    await f.open('/quote/' + A);
    await expect(emailInput(page)).toHaveValue('alice@example.invalid');

    await f.open('/quote/' + B);
    await expect(emailInput(page)).toHaveValue('bob@example.invalid');
    expect(f.errors).toEqual([]);
  });
});