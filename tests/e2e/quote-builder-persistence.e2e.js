import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Quote Builder — customer & quote details persistence (Phase 2 area 1).
 *
 * Fully mocked. Edits the customer email and phone, saves once, confirms the
 * exact payload the SDK sent, then re-navigates and confirms the saved values
 * come back from the mock store — proving the builder writes and re-hydrates
 * customer details. No production record is read or written.
 */

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const quote = (id, name) => ({
  id,
  customer_name: name,
  customer_email: name.toLowerCase() + '@example.invalid',
  customer_phone: '4165550100',
  customer_address: '1 Fixture St',
  customer_city: 'Toronto',
  customer_postal_code: 'M1M1M1',
  customer_id: 'dddddddddddddddddddddddd',
  quote_number: 'TC-FIX-' + id,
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
});

const email = (page) => page.locator('[data-tour="customer-section"] input[type="email"]');
const phone = (page) => page.locator('[data-tour="customer-section"] input[placeholder="(555) 555-5555"]');

test('edits to customer email and phone are saved and re-hydrated on reopen', async ({ page }) => {
  const f = await mockApp(page, {
    quotes: [quote(A, 'Alice')],
    // The Quote Builder save gate requires a site-visit date (from the quote
    // report) and at least one service line item, so seed both so the save
    // reaches the PUT instead of failing validation.
    quoteReports: [{ id: 'r1', quote_id: A, site_visit_date: '2026-10-15', p3_verified: false }],
    serviceLineItems: [{ id: 'sl1', quote_id: A, service_type: 'Plumbing', line_item_name: 'Tub rough-in', quantity: 1, unit_price: 500, total_price: 500, is_optional: false }],
  });
  await f.open('/quote/' + A);

  await expect(email(page)).toHaveValue('alice@example.invalid');
  await expect(phone(page)).toHaveValue('4165550100');

  await email(page).fill('edited@example.invalid');
  await phone(page).fill('4165550199');
  await page.locator('[data-tour="save-quote-btn"]').click();

  await expect.poll(
    () => f.writes.filter((w) => w.entity === 'Quote' && w.suffix === A && w.method === 'PUT').length,
  ).toBe(1);
  const write = f.writes.find((w) => w.entity === 'Quote' && w.suffix === A && w.method === 'PUT');
  expect(write.body.customer_email).toBe('edited@example.invalid');
  expect(write.body.customer_phone).toBe('4165550199');

  // The mock store carried the update — a fresh open re-hydrates the saved values.
  await f.open('/quote/' + A);
  await expect(email(page)).toHaveValue('edited@example.invalid');
  await expect(phone(page)).toHaveValue('4165550199');
  expect(f.errors).toEqual([]);
});

test('quote details card shows the quote number and customer name from the record', async ({ page }) => {
  const f = await mockApp(page, { quotes: [quote(A, 'Alice')] });
  await f.open('/quote/' + A);
  await expect(page.locator('[data-tour="quote-details"]')).toBeVisible();
  await expect(page.getByText('TC-FIX-' + A, { exact: false }).first()).toBeVisible();
  await expect(email(page)).toHaveValue('alice@example.invalid');
  expect(f.errors).toEqual([]);
});