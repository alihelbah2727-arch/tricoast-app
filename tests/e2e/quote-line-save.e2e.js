import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Quote line-item persistence (Batch P3).
 *
 * The save writes two things: the Quote record (totals) and the line items
 * through `saveQuoteLineItems`. This file pins the LINE payload contract, which
 * is what stops a save from duplicating scope:
 *
 *   - every row leaves with `client_row_id`, its identity on screen, so a
 *     retried or overlapping save updates the row instead of inserting a copy
 *   - editor-only fields (`_key`) and audit fields are stripped
 *   - a row with no name is not sent at all
 *   - `manageLineIds` carries only the ids this editor loaded, so the function
 *     can never delete a line somebody else added while the editor was open
 *
 * Fully mocked: no production record is read or written.
 */

const Q = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const ROW_IDS = {
  services: ['s1', 's2'],
  materials: ['m1'],
};

const quote = (extra = {}) => ({
  id: Q,
  customer_name: 'Line Save Fixture',
  customer_email: 'lines@example.invalid',
  quote_number: 'TC-LINES-1',
  renovation_type: '3PC Bathroom',
  status: 'New',
  is_active: true,
  region: 'Ontario',
  sales_rep_name: 'Fixture Admin',
  sales_rep_email: 'fixture@example.invalid',
  quote_date: '2026-10-23',
  created_date: '2026-10-23T01:00:00Z',
  tax_rate: 13,
  ...extra,
});

const svc = (id, extra = {}) => ({
  id,
  quote_id: Q,
  line_item_name: 'Service ' + id,
  service_type: 'Plumbing',
  quantity: 1,
  unit_price: 500,
  total_price: 500,
  is_optional: false,
  approval_status: 'Approved',
  ...extra,
});

const mat = (id, extra = {}) => ({
  id,
  quote_id: Q,
  material: 'Material ' + id,
  material_name: 'Material ' + id,
  quantity: 1,
  unit_price: 100,
  total_price: 100,
  is_optional: false,
  ...extra,
});

const report = { id: 'r1', quote_id: Q, site_visit_date: '2026-10-15', p3_verified: false };

/** Save, then hand back the saveQuoteLineItems payload the app sent. */
async function saveAndReadPayload(page, f) {
  await page.locator('[data-tour="save-quote-btn"]').click();
  const call = await f.waitForWrite((w) => w.fn === 'saveQuoteLineItems');
  return call.body;
}

test.describe('Quote line save — payload identity', () => {
  test('every service row leaves with a client_row_id so a retry cannot duplicate it', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote()], quoteReports: [report], serviceLineItems: [svc('s1'), svc('s2')] });
    await f.open('/quote/' + Q);

    const body = await saveAndReadPayload(page, f);
    expect(body.services).toHaveLength(2);
    for (const row of body.services) {
      expect(row.client_row_id, 'row ' + row.id + ' has no client_row_id').toBeTruthy();
    }
    expect(f.errors).toEqual([]);
  });

  test('every material row leaves with a client_row_id', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote()], quoteReports: [report], materialLineItems: [mat('m1')] });
    await f.open('/quote/' + Q);

    const body = await saveAndReadPayload(page, f);
    expect(body.materials).toHaveLength(1);
    expect(body.materials[0].client_row_id).toBeTruthy();
    expect(f.errors).toEqual([]);
  });

  test('the payload names the quote it belongs to', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote()], quoteReports: [report], serviceLineItems: [svc('s1')] });
    await f.open('/quote/' + Q);

    const body = await saveAndReadPayload(page, f);
    expect(body.quoteId).toBe(Q);
    expect(f.errors).toEqual([]);
  });

  test('editor-only and audit fields are stripped from the rows', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote()], quoteReports: [report], serviceLineItems: [svc('s1')] });
    await f.open('/quote/' + Q);

    const body = await saveAndReadPayload(page, f);
    const row = body.services[0];
    expect(row).not.toHaveProperty('_key');
    expect(row).not.toHaveProperty('created_date');
    expect(row).not.toHaveProperty('updated_date');
    expect(f.errors).toEqual([]);
  });

  test('a service row with no name is never sent', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      quoteReports: [report],
      serviceLineItems: [svc('s1'), svc('s2', { line_item_name: '   ' })],
    });
    await f.open('/quote/' + Q);

    const body = await saveAndReadPayload(page, f);
    expect(body.services.map((s) => s.line_item_name.trim())).not.toContain('');
    expect(body.services).toHaveLength(1);
    expect(f.errors).toEqual([]);
  });

  test('a material row with no material is never sent', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      quoteReports: [report],
      materialLineItems: [mat('m1'), mat('m2', { material: '', material_name: '' })],
    });
    await f.open('/quote/' + Q);

    const body = await saveAndReadPayload(page, f);
    expect(body.materials).toHaveLength(1);
    expect(body.materials[0].id).toBe('m1');
    expect(f.errors).toEqual([]);
  });

  test('an optional line is still sent, with its optional flag intact', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      quoteReports: [report],
      serviceLineItems: [svc('s1'), svc('s2', { is_optional: true })],
    });
    await f.open('/quote/' + Q);

    const body = await saveAndReadPayload(page, f);
    const optional = body.services.find((s) => s.id === 's2');
    expect(optional).toBeTruthy();
    expect(optional.is_optional).toBe(true);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Quote line save — managed ids', () => {
  test('manageLineIds lists exactly the service ids this editor loaded', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote()], quoteReports: [report], serviceLineItems: [svc('s1'), svc('s2')] });
    await f.open('/quote/' + Q);

    const body = await saveAndReadPayload(page, f);
    expect([...body.manageLineIds.services].sort()).toEqual([...ROW_IDS.services].sort());
    expect(f.errors).toEqual([]);
  });

  test('manageLineIds lists exactly the material ids this editor loaded', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote()], quoteReports: [report], materialLineItems: [mat('m1')] });
    await f.open('/quote/' + Q);

    const body = await saveAndReadPayload(page, f);
    expect(body.manageLineIds.materials).toEqual(ROW_IDS.materials);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Quote line save — empty and repeated saves', () => {
  test('a quote with no lines still sends both collections as arrays', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote()], quoteReports: [report] });
    await f.open('/quote/' + Q);

    const body = await saveAndReadPayload(page, f);
    expect(Array.isArray(body.services)).toBe(true);
    expect(Array.isArray(body.materials)).toBe(true);
    expect(body.services).toHaveLength(0);
    expect(body.materials).toHaveLength(0);
    expect(f.errors).toEqual([]);
  });

  test('one click saves the lines exactly once', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote()], quoteReports: [report], serviceLineItems: [svc('s1')] });
    await f.open('/quote/' + Q);

    await saveAndReadPayload(page, f);
    await page.waitForTimeout(500);
    expect(f.writes.filter((w) => w.fn === 'saveQuoteLineItems')).toHaveLength(1);
    expect(f.errors).toEqual([]);
  });

  test('a second save of an unchanged quote does not duplicate the line', async ({ page }) => {
    const f = await mockApp(page, { quotes: [quote()], quoteReports: [report], serviceLineItems: [svc('s1')] });
    await f.open('/quote/' + Q);

    await saveAndReadPayload(page, f);
    const second = await saveAndReadPayload(page, f);
    expect(second.services).toHaveLength(1);
    expect(f.errors).toEqual([]);
  });
});