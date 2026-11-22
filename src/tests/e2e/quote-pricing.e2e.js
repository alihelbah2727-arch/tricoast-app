import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Quote pricing, calculations and persistence (Batch P1).
 *
 * Every number asserted here is the value `calculateQuoteTotals`
 * (src/lib/quoteUtils.js) and the CalculationsPanel (`Summary` card) actually
 * produce, so the tests pin the pricing rules rather than the formatting:
 *
 *   service total   = Σ total_price of non-optional service lines
 *   material total  = Σ (unit_price || material_allowance) × qty × 1.55,
 *                     raw cost for Tile Install, credits at raw cost
 *   management fee  = 25% of the scope labour of lines that include it
 *   condo charge    = 10% of (scope labour + service total), when enabled
 *   subtotal        = service + material + condo + contingency + permit
 *   tax             = subtotal × tax_rate, region label GST / PST+GST / HST
 *   total           = subtotal + tax, unless an admin manual override is set
 *
 * Fully mocked: no production record is read or written.
 */

const Q = 'aaaaaaaaaaaaaaaaaaaaaaaa';

const quote = (extra = {}) => ({
  id: Q,
  customer_name: 'Pricing Fixture',
  customer_email: 'pricing@example.invalid',
  customer_phone: '4165550100',
  customer_id: 'dddddddddddddddddddddddd',
  quote_number: 'TC-PRICE-1',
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
  subtotal: 0,
  total: 0,
  ...extra,
});

const svc = (id, total, extra = {}) => ({
  id,
  quote_id: Q,
  service_type: 'Plumbing',
  line_item_name: 'Service ' + id,
  quantity: 1,
  unit_price: total,
  total_price: total,
  is_optional: false,
  approval_status: 'Approved',
  ...extra,
});

const mat = (id, unitPrice, extra = {}) => ({
  id,
  quote_id: Q,
  material_name: 'Material ' + id,
  quantity: 1,
  unit_price: unitPrice,
  total_price: unitPrice,
  is_optional: false,
  ...extra,
});

const scope = (id, labour, extra = {}) => ({
  id,
  quote_id: Q,
  include_management_fee: false,
  scope_labour_prices: { Labour: labour, Plumbing: 0, Electrical: 0, HVAC: 0 },
  ...extra,
});

/** The label/value row inside the Summary card (e.g. "Subtotal  1,155.00"). */
const amountRow = (page, label) =>
  page.locator('div.flex.justify-between').filter({ has: page.getByText(label, { exact: true }) }).first();

/** The switch that sits beside a toggle label in the Summary card. */
const toggle = (page, label) =>
  page.getByText(label, { exact: true }).first().locator('..').getByRole('switch');

test.describe('Quote pricing — material markup', () => {
  test('materials are billed at the 1.55 markup and roll into subtotal and total', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote()], materialLineItems: [mat('m1', 100)] });
    await f.open('/quote/' + Q);

    await expect(amountRow(page, 'Materials (×1.55 markup)')).toContainText('155.00');
    await expect(amountRow(page, 'Subtotal')).toContainText('155.00');
    await expect(amountRow(page, 'Total')).toContainText('175.15'); // 155 + 13% HST
    expect(f.errors).toEqual([]);
  });

  test('a Tile Install quote bills materials at raw cost with no markup', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote({ renovation_type: 'Tile Install' })],
      materialLineItems: [mat('m1', 100)],
    });
    await f.open('/quote/' + Q);

    await expect(amountRow(page, 'Materials (×1.55 markup)')).toContainText('100.00');
    await expect(amountRow(page, 'Total')).toContainText('113.00');
    expect(f.errors).toEqual([]);
  });

  test('a credited material is refunded at raw cost, never at the marked-up price', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      materialLineItems: [mat('m1', 200), mat('m2', -50)],
    });
    await f.open('/quote/' + Q);

    // 200 × 1.55 = 310, minus the 50 credit with no markup = 260.
    await expect(amountRow(page, 'Materials (×1.55 markup)')).toContainText('260.00');
    expect(f.errors).toEqual([]);
  });

  test('a material with no unit price falls back to its allowance before markup', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      materialLineItems: [mat('m1', 0, { material_allowance: 80 })],
    });
    await f.open('/quote/' + Q);

    await expect(amountRow(page, 'Materials (×1.55 markup)')).toContainText('124.00');
    expect(f.errors).toEqual([]);
  });

  test('optional materials are excluded from the marked-up material total', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      materialLineItems: [mat('m1', 100), mat('m2', 100, { is_optional: true })],
    });
    await f.open('/quote/' + Q);

    await expect(amountRow(page, 'Materials (×1.55 markup)')).toContainText('155.00');
    expect(f.errors).toEqual([]);
  });

  test('quantity multiplies before the markup is applied', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      materialLineItems: [mat('m1', 50, { quantity: 4 })],
    });
    await f.open('/quote/' + Q);

    // 50 × 4 = 200 raw → 310 marked up.
    await expect(amountRow(page, 'Materials (×1.55 markup)')).toContainText('310.00');
    expect(f.errors).toEqual([]);
  });
});

test.describe('Quote pricing — services', () => {
  test('service lines are summable and optional services stay out of the total', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      serviceLineItems: [svc('s1', 1000), svc('s2', 250), svc('s3', 400, { is_optional: true })],
    });
    await f.open('/quote/' + Q);

    await expect(amountRow(page, 'Services Total')).toContainText('1,250.00');
    // 1,250 + 13% = 1,412.50 — the 400 optional line is not billed.
    await expect(amountRow(page, 'Total')).toContainText('1,412.50');
    expect(f.errors).toEqual([]);
  });

  test('a quote with no billable lines shows zero, never NaN', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote()] });
    await f.open('/quote/' + Q);

    await expect(amountRow(page, 'Subtotal')).toContainText('0.00');
    await expect(amountRow(page, 'Total')).toContainText('0.00');
    await expect(page.getByText('NaN')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('the AFS difference surfaces the gap between the sold price and the retail price', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      materialLineItems: [mat('m1', 200, { price_per_unit_sold: 300, retail: 200 })],
    });
    await f.open('/quote/' + Q);

    // |300 × 1 − 200| = 100.
    await expect(amountRow(page, 'AFS Difference')).toContainText('100.00');
    expect(f.errors).toEqual([]);
  });
});

test.describe('Quote pricing — tax by region', () => {
  test('Ontario is labelled HST and taxed at the stored rate', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote({ tax_rate: 13 })], serviceLineItems: [svc('s1', 1000)] });
    await f.open('/quote/' + Q);

    await expect(page.getByText('HST (13%)', { exact: true })).toBeVisible();
    await expect(amountRow(page, 'HST (13%)')).toContainText('130.00');
    expect(f.errors).toEqual([]);
  });

  test('Alberta is labelled GST', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote({ region: 'Alberta', tax_rate: 5 })],
      serviceLineItems: [svc('s1', 1000)],
    });
    await f.open('/quote/' + Q);

    await expect(page.getByText('GST (5%)', { exact: true })).toBeVisible();
    await expect(amountRow(page, 'GST (5%)')).toContainText('50.00');
    expect(f.errors).toEqual([]);
  });

  test('British Columbia is labelled PST+GST', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote({ region: 'British Columbia', tax_rate: 12 })],
      serviceLineItems: [svc('s1', 1000)],
    });
    await f.open('/quote/' + Q);

    await expect(page.getByText('PST+GST (12%)', { exact: true })).toBeVisible();
    await expect(amountRow(page, 'PST+GST (12%)')).toContainText('120.00');
    expect(f.errors).toEqual([]);
  });

  test('a zero tax rate adds no tax to the total', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote({ tax_rate: 0 })], serviceLineItems: [svc('s1', 1000)] });
    await f.open('/quote/' + Q);

    await expect(amountRow(page, 'Total')).toContainText('1,000.00');
    expect(f.errors).toEqual([]);
  });
});

test.describe('Quote pricing — management fee, condo, contingency', () => {
  test('the management fee is 25% of the scope labour on an included line', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      scopeLineItems: [scope('sc1', 400, { include_management_fee: true })],
    });
    await f.open('/quote/' + Q);

    await expect(amountRow(page, '25% Management Fee')).toContainText('100.00');
    expect(f.errors).toEqual([]);
  });

  test('a scope line without the management flag contributes no fee', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      scopeLineItems: [scope('sc1', 400, { include_management_fee: false })],
    });
    await f.open('/quote/' + Q);

    await expect(amountRow(page, '25% Management Fee')).toContainText('0.00');
    expect(f.errors).toEqual([]);
  });

  test('enabling the condo charge adds 10% of the service total to the subtotal', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote({ condo_charge_enabled: true })],
      serviceLineItems: [svc('s1', 1000)],
    });
    await f.open('/quote/' + Q);

    await expect(amountRow(page, '10% Condo Charge (on scope labour)')).toContainText('100.00');
    await expect(amountRow(page, 'Subtotal')).toContainText('1,100.00');
    expect(f.errors).toEqual([]);
  });

  test('enabling the condo charge reveals the required site-access fields', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote({ condo_charge_enabled: true })], serviceLineItems: [svc('s1', 1000)] });
    await f.open('/quote/' + Q);

    await expect(page.getByText('Condo Site Access')).toBeVisible();
    await expect(page.getByText('Buzz Code', { exact: false })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('a quote without the condo charge shows no site-access fields', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote({ condo_charge_enabled: false })] });
    await f.open('/quote/' + Q);

    await expect(page.getByText('Condo Site Access')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('a contingency amount is added to the subtotal before tax', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote({ contingency_enabled: true, contingency_amount: 500 })],
      serviceLineItems: [svc('s1', 1000)],
    });
    await f.open('/quote/' + Q);

    await expect(amountRow(page, 'Subtotal')).toContainText('1,500.00');
    await expect(amountRow(page, 'Total')).toContainText('1,695.00'); // 1,500 + 195
    expect(f.errors).toEqual([]);
  });

  test('turning the contingency switch on stores the flag on the quote', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      quoteReports: [{ id: 'r1', quote_id: Q, site_visit_date: '2026-10-15', p3_verified: false }],
      serviceLineItems: [svc('s1', 1000)],
    });
    await f.open('/quote/' + Q);

    await toggle(page, 'Contingency').first().click();
    await page.locator('[data-tour="save-quote-btn"]').click();

    await expect.poll(() => f.writes.filter((w) => w.entity === 'Quote' && w.method === 'PUT').length).toBe(1);
    const put = f.writes.find((w) => w.entity === 'Quote' && w.method === 'PUT');
    expect(put.body.contingency_enabled).toBe(true);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Quote pricing — admin override and locked contracts', () => {
  test('an admin manual override shows the MANUAL badge beside the agreed total', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote({ manual_total_override: 2000 })],
      serviceLineItems: [svc('s1', 1000)],
    });
    await f.open('/quote/' + Q);

    await expect(page.getByText('MANUAL', { exact: true })).toBeVisible();
    await expect(page.getByText('2,000.00', { exact: true })).toBeVisible();
    // The calculated total is still shown, struck through, so the difference is visible.
    await expect(page.locator('div.line-through').filter({ hasText: '1,130.00' })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('a sold contract is read-only for a non-admin: the pricing toggles are disabled', async ({ page }) => {
    const f = await mockApp(page, {
      user: { id: 'fin1', email: 'fin@example.invalid', full_name: 'Fin Finance', role: 'finance', passcode_verified: true },
      quotes: [quote({ status: 'Sold' })],
      serviceLineItems: [svc('s1', 1000)],
    });
    await f.open('/quote/' + Q);

    await expect(toggle(page, 'Contingency').first()).toBeDisabled();
    await expect(toggle(page, '25% Management Fee').first()).toBeDisabled();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Quote pricing — persistence', () => {
  test('saving writes the computed service, material, subtotal, tax and total', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      quoteReports: [{ id: 'r1', quote_id: Q, site_visit_date: '2026-10-15', p3_verified: false }],
      serviceLineItems: [svc('s1', 1000)],
      materialLineItems: [mat('m1', 100)],
    });
    await f.open('/quote/' + Q);

    await page.locator('[data-tour="save-quote-btn"]').click();
    await expect.poll(() => f.writes.filter((w) => w.entity === 'Quote' && w.method === 'PUT').length).toBe(1);

    const put = f.writes.find((w) => w.entity === 'Quote' && w.method === 'PUT');
    expect(put.body.service_total).toBe(1000);
    expect(put.body.material_total).toBeCloseTo(155, 2);
    expect(put.body.subtotal).toBeCloseTo(1155, 2);
    expect(put.body.tax_amount).toBeCloseTo(150.15, 2);
    expect(put.body.total).toBeCloseTo(1305.15, 2);
    expect(f.errors).toEqual([]);
  });

  test('the persisted total equals what the Summary card shows', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      quoteReports: [{ id: 'r1', quote_id: Q, site_visit_date: '2026-10-15', p3_verified: false }],
      serviceLineItems: [svc('s1', 1000)],
    });
    await f.open('/quote/' + Q);

    await expect(amountRow(page, 'Total')).toContainText('1,130.00');
    await page.locator('[data-tour="save-quote-btn"]').click();
    await expect.poll(() => f.writes.filter((w) => w.entity === 'Quote' && w.method === 'PUT').length).toBe(1);

    const put = f.writes.find((w) => w.entity === 'Quote' && w.method === 'PUT');
    expect(put.body.total).toBeCloseTo(1130, 2);
    expect(f.errors).toEqual([]);
  });
});