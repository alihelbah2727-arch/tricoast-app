import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * AFS adjustment math and credits (Batch P4).
 *
 * An AFS add-on is the price-after-signing change order. The arithmetic the
 * user sees is (AfsConfiguratorPanel):
 *
 *   material difference = price_per_unit_sold × qty − (retail || allowance)
 *   removed material    = −(retail || allowance)          (full credit back)
 *   original total      = Σ (retail || allowance) of the parent's materials
 *   cost difference     = Σ row differences                (pre-tax)
 *   final add-on total  = cost difference                  (pre-tax)
 *
 * The direction matters: raising a price is a positive change order, lowering it
 * or removing a line is a credit, and a credit is always reported against the
 * ORIGINAL sold value rather than the new one.
 *
 * Fully mocked: no production record is read or written.
 */

const PARENT = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const CHILD = 'bbbbbbbbbbbbbbbbbbbbbbbb';

const parent = (extra = {}) => ({
  id: PARENT,
  customer_name: 'AFS Fixture',
  customer_email: 'afs@example.invalid',
  customer_phone: '4165550100',
  customer_id: 'dddddddddddddddddddddddd',
  quote_number: 'TC-AFS-PARENT',
  renovation_type: '3PC Bathroom',
  status: 'Sold',
  is_active: true,
  region: 'Ontario',
  sales_rep_name: 'Fixture Admin',
  sales_rep_email: 'fixture@example.invalid',
  store_number: '7001',
  store_name: 'Fixture Store',
  district: 'GTA',
  quote_date: '2026-10-01',
  sold_date: '2026-10-05',
  tax_rate: 13,
  subtotal: 1000,
  total: 1130,
  created_date: '2026-10-01T01:00:00Z',
  updated_date: '2026-10-01T01:00:00Z',
  ...extra,
});

const afsChild = (extra = {}) => ({
  id: CHILD,
  parent_quote_id: PARENT,
  customer_name: 'AFS Fixture',
  quote_number: 'TC-AFS-CHILD',
  renovation_type: 'AFS Add-on',
  status: 'Pending',
  is_active: true,
  region: 'Ontario',
  tax_rate: 13,
  subtotal: 100,
  total: 113,
  created_date: '2026-10-06T01:00:00Z',
  ...extra,
});

/** A parent material line as the AFS baseline sees it. */
const mat = (id, retail, extra = {}) => ({
  id,
  quote_id: PARENT,
  material: 'Material ' + id,
  material_name: 'Material ' + id,
  sku: 'SKU-' + id,
  description: 'Material ' + id,
  quantity: 1,
  unit_price: retail,
  material_allowance: retail,
  retail,
  total_allowance: retail,
  total_price: retail,
  is_optional: false,
  ...extra,
});

/** Open the AFS side panel from a Sold quote, then the configurator. */
async function openConfigurator(page, f) {
  await f.open('/quote/' + PARENT);
  await page.getByRole('button', { name: 'Material AFS Add-On' }).click();
  await expect(page.getByText('AFS Summary', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Configure AFS' }).click();
  await expect(page.getByText('AFS Add-on Configurator', { exact: true })).toBeVisible();
}

/** Expand a material row's editor (it may already be open). */
async function openRowEditor(page) {
  const price = page.getByPlaceholder('0.00');
  if (await price.first().isVisible().catch(() => false)) return price.first();
  await page.getByRole('button', { name: 'Change' }).first().click();
  await expect(price.first()).toBeVisible();
  return price.first();
}

/** Price the first material row and commit the row. */
async function priceRow(page, qty, price) {
  const priceInput = await openRowEditor(page);
  const qtyInput = page.locator('input[inputmode="decimal"]').first();
  await qtyInput.fill(String(qty));
  await priceInput.fill(String(price));
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
}

/** Text of the banner/footer block that carries `label` and its value. */
const amountBlock = async (page, label) =>
  (await page.getByText(label, { exact: true }).locator('..').innerText()).replace(/\s+/g, ' ');

test.describe('AFS — parent summary', () => {
  test('a parent with no AFS add-on reports zero and explains what AFS means', async ({ page }) => {
    const f = await mockApp(page, { quotes: [parent()], materialLineItems: [mat('ml1', 400)] });
    await f.open('/quote/' + PARENT);
    await page.getByRole('button', { name: 'Material AFS Add-On' }).click();

    expect(await amountBlock(page, 'Current AFS')).toContain('$0.00');
    await expect(page.getByText('No AFS adjustments yet', { exact: false })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('an existing AFS add-on is reported as the current AFS value', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [parent(), afsChild({ subtotal: 100, total: 113 })],
      materialLineItems: [mat('ml1', 400)],
    });
    await f.open('/quote/' + PARENT);
    await page.getByRole('button', { name: 'Material AFS Add-On' }).click();

    expect(await amountBlock(page, 'Current AFS')).toContain('$100.00');
    expect(f.errors).toEqual([]);
  });

  test('the AFS add-on quote number is shown so the change order can be opened', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [parent(), afsChild()],
      materialLineItems: [mat('ml1', 400)],
    });
    await f.open('/quote/' + PARENT);
    await page.getByRole('button', { name: 'Material AFS Add-On' }).click();

    await expect(page.getByRole('button', { name: 'TC-AFS-CHILD' })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('a credit-only AFS add-on is labelled as a credit, not a negative total', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [parent(), afsChild({ subtotal: -50, total: -56.5 })],
      materialLineItems: [mat('ml1', 400)],
    });
    await f.open('/quote/' + PARENT);
    await page.getByRole('button', { name: 'Material AFS Add-On' }).click();

    const current = await amountBlock(page, 'Current AFS');
    expect(current).toContain('$50.00');
    expect(current).toContain('(credit)');
    expect(f.errors).toEqual([]);
  });
});

test.describe('AFS — original total', () => {
  test('the original total is the sum of the parent materials', async ({ page }) => {
    const f = await mockApp(page, { quotes: [parent()], materialLineItems: [mat('ml1', 400), mat('ml2', 250)] });
    await openConfigurator(page, f);

    expect(await amountBlock(page, 'Original Total')).toContain('$650.00');
    expect(f.errors).toEqual([]);
  });

  test('a material with no retail price falls back to its allowance', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [parent()],
      materialLineItems: [mat('ml1', 0, { retail: 0, total_allowance: 300, material_allowance: 300 })],
    });
    await openConfigurator(page, f);

    expect(await amountBlock(page, 'Original Total')).toContain('$300.00');
    expect(f.errors).toEqual([]);
  });
});

test.describe('AFS — adjustment direction', () => {
  test('a raised price is a positive change order against the original value', async ({ page }) => {
    const f = await mockApp(page, { quotes: [parent()], materialLineItems: [mat('ml1', 400)] });
    await openConfigurator(page, f);
    await priceRow(page, 1, 500);

    expect(await amountBlock(page, 'Cost Difference')).toContain('+$100.00');
    expect(f.errors).toEqual([]);
  });

  test('the final add-on total equals the pre-tax cost difference', async ({ page }) => {
    const f = await mockApp(page, { quotes: [parent()], materialLineItems: [mat('ml1', 400)] });
    await openConfigurator(page, f);
    await priceRow(page, 1, 500);

    const final = await amountBlock(page, 'Final Add-on Total');
    expect(final).toContain('+$100.00');
    expect(final).toContain('pre-tax');
    expect(f.errors).toEqual([]);
  });

  test('the row reports the new AFS unit price and its own difference', async ({ page }) => {
    const f = await mockApp(page, { quotes: [parent()], materialLineItems: [mat('ml1', 400)] });
    await openConfigurator(page, f);
    await priceRow(page, 1, 500);

    await expect(page.getByText('AFS $500.00 / unit')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('quantity multiplies the AFS price before the difference is taken', async ({ page }) => {
    const f = await mockApp(page, { quotes: [parent()], materialLineItems: [mat('ml1', 400)] });
    await openConfigurator(page, f);
    await priceRow(page, 2, 500);

    // 500 × 2 = 1,000 against the 400 baseline.
    expect(await amountBlock(page, 'Cost Difference')).toContain('+$600.00');
    expect(f.errors).toEqual([]);
  });

  test('a lowered price is reported as a credit, not as an increase', async ({ page }) => {
    const f = await mockApp(page, { quotes: [parent()], materialLineItems: [mat('ml1', 400)] });
    await openConfigurator(page, f);
    await priceRow(page, 1, 200);

    expect(await amountBlock(page, 'Cost Difference')).toContain('-$200.00');
    expect(f.errors).toEqual([]);
  });

  test('pricing a line at exactly its original value is a zero adjustment', async ({ page }) => {
    const f = await mockApp(page, { quotes: [parent()], materialLineItems: [mat('ml1', 400)] });
    await openConfigurator(page, f);
    await priceRow(page, 1, 400);

    expect(await amountBlock(page, 'Cost Difference')).toContain('+$0.00');
    expect(f.errors).toEqual([]);
  });

  test('pricing one material leaves the untouched materials out of the difference', async ({ page }) => {
    const f = await mockApp(page, { quotes: [parent()], materialLineItems: [mat('ml1', 400), mat('ml2', 250)] });
    await openConfigurator(page, f);
    await priceRow(page, 1, 500);

    // Only the edited row moves: +100, not 100 against the 650 baseline.
    expect(await amountBlock(page, 'Cost Difference')).toContain('+$100.00');
    expect(await amountBlock(page, 'Original Total')).toContain('$650.00');
    expect(f.errors).toEqual([]);
  });

  test('removing a material credits its full original value back to the customer', async ({ page }) => {
    const f = await mockApp(page, { quotes: [parent()], materialLineItems: [mat('ml1', 400), mat('ml2', 250)] });
    await openConfigurator(page, f);

    await page.getByRole('button', { name: 'Remove' }).first().click();

    expect(await amountBlock(page, 'Cost Difference')).toContain('-$400.00');
    expect(f.errors).toEqual([]);
  });
});

test.describe('AFS — saving the add-on', () => {
  test('saving posts a create request for the parent quote', async ({ page }) => {
    const f = await mockApp(page, { quotes: [parent()], materialLineItems: [mat('ml1', 400)] });
    await openConfigurator(page, f);
    await priceRow(page, 1, 500);

    await page.getByRole('button', { name: 'Create AFS Add-on' }).click();
    const call = await f.waitForWrite((w) => w.fn === 'createAfsAddon');
    expect(call.body.quoteId).toBe(PARENT);
    expect(call.body.mode).toBe('create');
    expect(f.errors).toEqual([]);
  });

  test('the request carries the AFS unit price that was entered', async ({ page }) => {
    const f = await mockApp(page, { quotes: [parent()], materialLineItems: [mat('ml1', 400)] });
    await openConfigurator(page, f);
    await priceRow(page, 1, 500);

    await page.getByRole('button', { name: 'Create AFS Add-on' }).click();
    const call = await f.waitForWrite((w) => w.fn === 'createAfsAddon');
    const item = (call.body.afsItems || []).find((i) => String(i.material || '').includes('ml1')) || call.body.afsItems?.[0];
    expect(item).toBeTruthy();
    expect(item.price_per_unit_sold).toBe(500);
    expect(f.errors).toEqual([]);
  });

  test('the request carries the parent contract tax rate', async ({ page }) => {
    const f = await mockApp(page, { quotes: [parent({ tax_rate: 5, region: 'Alberta' })], materialLineItems: [mat('ml1', 400)] });
    await openConfigurator(page, f);
    await priceRow(page, 1, 500);

    await page.getByRole('button', { name: 'Create AFS Add-on' }).click();
    const call = await f.waitForWrite((w) => w.fn === 'createAfsAddon');
    expect(call.body.taxRate).toBe(5);
    expect(f.errors).toEqual([]);
  });
});