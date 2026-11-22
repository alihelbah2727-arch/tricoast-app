import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * AFS trade-scope credits (Batch P4b).
 *
 * A trade scope document must credit an AFS change at the ORIGINAL job's trade
 * price for that service — never at the AFS change-order line's own price, and
 * never in the Labour catch-all. The same rule drives the on-screen Scope panel
 * (useAfsPricedServices → applyOriginalTradePricing) and the printed document,
 * so pinning it on screen pins the routing for both.
 *
 * Direction: a removal keeps its credit negative, so the trade must never gain
 * a positive amount for it.
 *
 * Two documented gaps are pinned as CURRENT behaviour on purpose (flagged
 * below): an unmatched change, and a custom original line.
 *
 * Fully mocked: no production record is read or written.
 */

const PARENT = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const CHILD = 'bbbbbbbbbbbbbbbbbbbbbbbb';

const parent = (extra = {}) => ({
  id: PARENT,
  customer_name: 'Trade Fixture',
  customer_email: 'trade@example.invalid',
  customer_phone: '4165550100',
  customer_id: 'dddddddddddddddddddddddd',
  quote_number: 'TC-AFS-TRADE-P',
  renovation_type: '3PC Bathroom',
  status: 'Sold',
  is_active: true,
  region: 'Ontario',
  sales_rep_name: 'Fixture Admin',
  sales_rep_email: 'fixture@example.invalid',
  store_number: '7001',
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
  customer_name: 'Trade Fixture',
  customer_email: 'trade@example.invalid',
  customer_phone: '4165550100',
  customer_id: 'dddddddddddddddddddddddd',
  quote_number: 'TC-AFS-TRADE-C',
  renovation_type: 'AFS Add-on',
  status: 'Sold',
  is_active: true,
  region: 'Ontario',
  sales_rep_name: 'Fixture Admin',
  sales_rep_email: 'fixture@example.invalid',
  quote_date: '2026-10-06',
  tax_rate: 13,
  subtotal: 100,
  tax_amount: 13,
  total: 113,
  created_date: '2026-10-06T01:00:00Z',
  updated_date: '2026-10-06T01:00:00Z',
  ...extra,
});

/** The original job's service line — the source of the trade credit. */
const originalLine = (extra = {}) => ({
  id: 'sl-parent-1',
  quote_id: PARENT,
  service_type: 'Plumbing',
  category: 'Plumbing',
  line_item_name: 'Replace faucet',
  description: 'Replace the bathroom faucet',
  quantity: 1,
  unit_price: 100,
  total_price: 100,
  scope_labour_prices: { Plumbing: 250 },
  is_custom: false,
  is_optional: false,
  approval_status: 'Approved',
  ...extra,
});

/** The AFS change-order line for that same service. */
const afsLine = (extra = {}) => ({
  id: 'sl-afs-1',
  quote_id: CHILD,
  service_type: 'AFS Service Adjustment',
  category: 'AFS Service Adjustment',
  line_item_name: 'Service adjustment — Replace faucet',
  description: 'Client upgraded the faucet finish',
  quantity: 1,
  unit_price: 100,
  total_price: 100,
  is_custom: false,
  is_optional: false,
  approval_status: 'Approved',
  ...extra,
});

/** Open the AFS change order's preview, where the Scope panel renders. */
async function openScope(page, { original = [originalLine()], afs = [afsLine()] } = {}) {
  const f = await mockApp(page, {
    quotes: [parent(), afsChild()],
    serviceLineItems: [...original, ...afs],
  });
  await f.open('/quote-preview/' + CHILD);
  await expect(page.getByText('TC-AFS-TRADE-C').first()).toBeVisible({ timeout: 20000 });
  return f;
}

/** The trade card that carries this trade's chip. */
const tradeCard = (page, trade) =>
  page.locator('div.border.rounded-xl').filter({ has: page.getByText(trade, { exact: true }) }).first();

test.describe('AFS trade credits — the trade the original job credited', () => {
  test('the changed service credits the Plumbing trade', async ({ page }) => {
    await openScope(page);
    await expect(tradeCard(page, 'Plumbing')).toContainText('1 item');
  });

  test('the credit is the original trade price, not the AFS delta', async ({ page }) => {
    await openScope(page);
    const plumbing = tradeCard(page, 'Plumbing');
    await expect(plumbing).toContainText('250.00');
    await expect(plumbing).not.toContainText('100.00');
  });

  test('the change does not fall into the Labour catch-all', async ({ page }) => {
    await openScope(page);
    const labour = tradeCard(page, 'Labour');
    await expect(labour).toContainText('0 items');
    await expect(labour).not.toContainText('250.00');
  });

  test('Electrical and HVAC stay untouched by a Plumbing change', async ({ page }) => {
    await openScope(page);
    await expect(tradeCard(page, 'Electrical')).toContainText('0 items');
    await expect(tradeCard(page, 'HVAC')).toContainText('0 items');
  });
});

test.describe('AFS trade credits — the original values that drive the amount', () => {
  test('a raised AFS price still credits the original trade price', async ({ page }) => {
    await openScope(page, { afs: [afsLine({ unit_price: 400, total_price: 400 })] });
    const plumbing = tradeCard(page, 'Plumbing');
    await expect(plumbing).toContainText('250.00');
    await expect(plumbing).not.toContainText('400.00');
  });

  test('a lowered AFS price still credits the original trade price', async ({ page }) => {
    await openScope(page, { afs: [afsLine({ unit_price: 60, total_price: 60 })] });
    const plumbing = tradeCard(page, 'Plumbing');
    await expect(plumbing).toContainText('250.00');
    await expect(plumbing).not.toContainText('60.00');
  });

  test('the original quantity multiplies the trade credit', async ({ page }) => {
    await openScope(page, { original: [originalLine({ quantity: 2 })] });
    await expect(tradeCard(page, 'Plumbing')).toContainText('500.00');
  });

  test('without a saved scope price the original unit price is the credit', async ({ page }) => {
    await openScope(page, { original: [originalLine({ scope_labour_prices: {} })] });
    const plumbing = tradeCard(page, 'Plumbing');
    await expect(plumbing).toContainText('100.00');
    await expect(plumbing).not.toContainText('250.00');
  });

  // Documented gap: a custom original line has no trade price to credit, so the
  // change is routed to its trade but credited nothing (never the unit price).
  test('a custom original line is routed but credits nothing', async ({ page }) => {
    await openScope(page, { original: [originalLine({ is_custom: true, scope_labour_prices: {} })] });
    const plumbing = tradeCard(page, 'Plumbing');
    await expect(plumbing).toContainText('1 item');
    await expect(plumbing).not.toContainText('100.00');
  });

  // Documented gap: with the original service deleted from the job there is no
  // trade to credit, so the change falls back to the Labour catch-all at the AFS
  // line's own price. Pinned so a future fix shows up as a failing test.
  test('a change whose original service is gone falls back to Labour at its own price', async ({ page }) => {
    await openScope(page, { original: [] });
    await expect(tradeCard(page, 'Labour')).toContainText('1 item');
    await expect(tradeCard(page, 'Plumbing')).toContainText('0 items');
  });
});

test.describe('AFS trade credits — a removal never credits a trade twice', () => {
  const removal = () => afsLine({ line_item_name: 'Removed service — Replace faucet', unit_price: -100, total_price: -100 });

  test('the removal stays in the original trade', async ({ page }) => {
    await openScope(page, { afs: [removal()] });
    await expect(tradeCard(page, 'Plumbing')).toContainText('1 item');
    await expect(tradeCard(page, 'Labour')).toContainText('0 items');
  });

  test('the removal does not add a positive amount to the trade', async ({ page }) => {
    await openScope(page, { afs: [removal()] });
    await expect(tradeCard(page, 'Plumbing')).not.toContainText('250.00');
  });
});

test.describe('AFS trade credits — other quotes are unaffected', () => {
  test('the original job still prices its own scope from its own line', async ({ page }) => {
    const f = await mockApp(page, { quotes: [parent()], serviceLineItems: [originalLine()] });
    await f.open('/quote-preview/' + PARENT);
    await expect(page.getByText('TC-AFS-TRADE-P').first()).toBeVisible({ timeout: 20000 });
    await expect(tradeCard(page, 'Plumbing')).toContainText('250.00');
    expect(f.errors).toEqual([]);
  });

  test('the original job reads no other quote’s service lines', async ({ page }) => {
    const f = await mockApp(page, { quotes: [parent()], serviceLineItems: [originalLine()] });
    await f.open('/quote-preview/' + PARENT);
    await expect(page.getByText('TC-AFS-TRADE-P').first()).toBeVisible({ timeout: 20000 });
    const strayReads = f.reads.filter(
      (r) => r.entity === 'ServiceLineItem' && r.q && r.q.quote_id && r.q.quote_id !== PARENT
    );
    expect(strayReads).toEqual([]);
  });

  test('opening the AFS change order writes nothing', async ({ page }) => {
    const f = await openScope(page);
    const serviceWrites = f.writes.filter((w) => w.entity === 'ServiceLineItem');
    expect(serviceWrites).toEqual([]);
    expect(f.errors).toEqual([]);
  });
});