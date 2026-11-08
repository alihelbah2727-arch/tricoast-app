import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';
import { makeQuote, makeUser, resetIds } from './lib/fixtures.mjs';

/**
 * Quote duplication and duplicate prevention (Batch P2).
 *
 * The Duplicate action (QuotesDashboard `duplicateMutation`) must copy the
 * commercial content of a quote while dropping everything that belongs to the
 * original transaction: signatures, approval decision, merge/add-on linkage,
 * PO and fulfilment state. These tests assert the persisted payloads rather
 * than the toast, so a silently-partial duplicate cannot pass.
 *
 * Fully mocked: no production record is read or written.
 */

const Q = 'aaaaaaaaaaaaaaaaaaaaaaaa';

const SOURCE = (extra = {}) => ({
  id: Q,
  quote_number: 'TC-SOURCE-1',
  customer_name: 'Dup Customer',
  customer_email: 'dup@example.invalid',
  customer_phone: '4165550100',
  renovation_type: '3PC Bathroom',
  status: 'Sold',
  is_active: true,
  region: 'Ontario',
  sales_rep_name: 'Jordan Rep',
  sales_rep_email: 'rep@example.invalid',
  store_number: '7001',
  lead_id: 'eeeeeeeeeeeeeeeeeeeeeeee',
  quote_date: '2026-10-01',
  tax_rate: 13,
  subtotal: 1000,
  total: 1130,
  parent_quote_id: 'parent-1',
  merged_from_quote_ids: ['m1', 'm2'],
  rep_signature: 'rep-sig',
  rep_signature_date: '2026-10-02',
  customer_signature: 'cust-sig',
  customer_signature_date: '2026-10-03',
  customer_printed_name: 'Dup Customer',
  signed_contract_url: 'https://example.invalid/signed.pdf',
  signed_contract_uploaded_by: 'admin@example.invalid',
  signed_contract_uploaded_date: '2026-10-03',
  approval_status: 'approved',
  approval_notes: 'ok',
  approved_by: 'manager@example.invalid',
  approval_requested_at: '2026-10-02',
  scheduling_notified: true,
  scheduling_ready: true,
  trade_start_dates: { Plumbing: '2026-10-10' },
  materials_completion_notified: true,
  created_date: '2026-10-01T01:00:00Z',
  updated_date: '2026-10-03T01:00:00Z',
  ...extra,
});

const service = (id, extra = {}) => ({
  id,
  quote_id: Q,
  service_type: 'Plumbing',
  line_item_name: 'Service ' + id,
  quantity: 1,
  unit_price: 500,
  total_price: 500,
  is_optional: false,
  approval_status: 'Approved',
  ...extra,
});

const material = (id, extra = {}) => ({
  id,
  quote_id: Q,
  material_name: 'Material ' + id,
  quantity: 2,
  unit_price: 100,
  total_price: 200,
  material_order_id: 'po-1',
  po_sent_date: '2026-10-04',
  po_sent_to: 'store@example.invalid',
  online_order_status: 'Delivered',
  online_order_date: '2026-10-05',
  eta: '2026-10-06',
  received_on_site: true,
  rough_material_list_id: 'rm-1',
  needs_review: true,
  review_reason: 'price',
  ...extra,
});

const attachment = (id, extra = {}) => ({
  id,
  quote_id: Q,
  file_name: 'drawing.png',
  file_url: 'https://example.invalid/drawing.png',
  category: 'Drawing',
  ...extra,
});

async function duplicateFirstQuote(page, f) {
  await f.open('/quotes');
  const actions = page.getByRole('button', { name: 'Quote actions' }).first();
  await expect(actions).toBeVisible();
  await actions.click();
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  return f.waitForWrite((w) => w.entity === 'Quote' && w.method === 'POST');
}

test.beforeEach(() => resetIds());

test.describe('Quote duplication — the new record', () => {
  test('creates a new quote with a fresh number and New status', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), quotes: [SOURCE()] });
    const created = await duplicateFirstQuote(page, f);

    expect(created.body.status).toBe('New');
    expect(created.body.quote_number).not.toBe('TC-SOURCE-1');
    expect(created.body.quote_number).toMatch(/^TC/);
    expect(f.errors).toEqual([]);
  });

  test('copies the customer and scope description to the duplicate', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), quotes: [SOURCE()] });
    const created = await duplicateFirstQuote(page, f);

    expect(created.body.customer_name).toBe('Dup Customer');
    expect(created.body.customer_email).toBe('dup@example.invalid');
    expect(created.body.renovation_type).toBe('3PC Bathroom');
    expect(f.errors).toEqual([]);
  });

  test('clears the signatures and the signed contract from the duplicate', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), quotes: [SOURCE()] });
    const created = await duplicateFirstQuote(page, f);

    expect(created.body.rep_signature).toBeUndefined();
    expect(created.body.rep_signature_date).toBeUndefined();
    expect(created.body.customer_signature).toBeUndefined();
    expect(created.body.customer_signature_date).toBeUndefined();
    expect(created.body.customer_printed_name).toBeUndefined();
    expect(created.body.signed_contract_url).toBeUndefined();
    expect(created.body.signed_contract_uploaded_by).toBeUndefined();
    expect(created.body.signed_contract_uploaded_date).toBeUndefined();
    expect(f.errors).toEqual([]);
  });

  test('resets the approval decision to not_required', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), quotes: [SOURCE()] });
    const created = await duplicateFirstQuote(page, f);

    expect(created.body.approval_status).toBe('not_required');
    expect(created.body.approval_notes).toBeUndefined();
    expect(created.body.approved_by).toBeUndefined();
    expect(created.body.approval_requested_at).toBeUndefined();
    expect(f.errors).toEqual([]);
  });

  test('drops the merge and add-on linkage so the duplicate is standalone', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), quotes: [SOURCE()] });
    const created = await duplicateFirstQuote(page, f);

    expect(created.body.merged_from_quote_ids).toEqual([]);
    expect(created.body.parent_quote_id).toBe('');
    expect(f.errors).toEqual([]);
  });

  test('drops the scheduling state inherited from the sold original', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), quotes: [SOURCE()] });
    const created = await duplicateFirstQuote(page, f);

    expect(created.body.scheduling_notified).toBeUndefined();
    expect(created.body.scheduling_ready).toBeUndefined();
    expect(created.body.trade_start_dates).toBeUndefined();
    expect(created.body.materials_completion_notified).toBeUndefined();
    expect(f.errors).toEqual([]);
  });

  test('stamps the duplicate with today\'s quote date', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), quotes: [SOURCE()] });
    const created = await duplicateFirstQuote(page, f);

    expect(created.body.quote_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(created.body.quote_date).not.toBe('2026-10-01');
    expect(f.errors).toEqual([]);
  });
});

test.describe('Quote duplication — copied line items', () => {
  test('copies every service line onto the duplicate\'s id', async ({ page }) => {
    const f = await mockApp(page, {
      user: makeUser({ role: 'admin' }),
      quotes: [SOURCE()],
      serviceLineItems: [service('s1'), service('s2', { line_item_name: 'Second', total_price: 250 })],
    });
    const created = await duplicateFirstQuote(page, f);

    await expect.poll(() => f.writes.filter((w) => w.entity === 'ServiceLineItem' && w.method === 'POST').length).toBe(2);
    const posts = f.writes.filter((w) => w.entity === 'ServiceLineItem' && w.method === 'POST');
    expect(posts.every((p) => p.body.quote_id === created.body.id || p.body.quote_id !== Q)).toBe(true);
    expect(posts.map((p) => p.body.line_item_name)).toEqual(expect.arrayContaining(['Service s1', 'Second']));
    expect(f.errors).toEqual([]);
  });

  test('copies material lines but resets PO and fulfilment state', async ({ page }) => {
    const f = await mockApp(page, {
      user: makeUser({ role: 'admin' }),
      quotes: [SOURCE()],
      materialLineItems: [material('m1')],
    });
    await duplicateFirstQuote(page, f);

    await expect.poll(() => f.writes.filter((w) => w.entity === 'MaterialLineItem' && w.method === 'POST').length).toBe(1);
    const post = f.writes.find((w) => w.entity === 'MaterialLineItem' && w.method === 'POST');

    expect(post.body.material_name).toBe('Material m1');
    expect(post.body.quantity).toBe(2);
    expect(post.body.online_order_status).toBe('N/A');
    expect(post.body.received_on_site).toBe(false);
    expect(post.body.material_order_id).toBeUndefined();
    expect(post.body.po_sent_date).toBeUndefined();
    expect(post.body.eta).toBeUndefined();
    expect(post.body.rough_material_list_id).toBeUndefined();
    expect(post.body.needs_review).toBeFalsy();
    expect(f.errors).toEqual([]);
  });

  test('copies attachments so the duplicate keeps its photos and drawings', async ({ page }) => {
    const f = await mockApp(page, {
      user: makeUser({ role: 'admin' }),
      quotes: [SOURCE()],
      quoteAttachments: [attachment('a1')],
    });
    await duplicateFirstQuote(page, f);

    await expect.poll(() => f.writes.filter((w) => w.entity === 'QuoteAttachment' && w.method === 'POST').length).toBe(1);
    const post = f.writes.find((w) => w.entity === 'QuoteAttachment' && w.method === 'POST');
    expect(post.body.file_url).toBe('https://example.invalid/drawing.png');
    expect(post.body.quote_id).not.toBe(Q);
    expect(f.errors).toEqual([]);
  });

  test('a quote with no line items duplicates the header only, with no line writes', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), quotes: [SOURCE()] });
    await duplicateFirstQuote(page, f);

    expect(f.writes.filter((w) => w.entity === 'ServiceLineItem')).toHaveLength(0);
    expect(f.writes.filter((w) => w.entity === 'MaterialLineItem')).toHaveLength(0);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Quote duplication — navigation and permissions', () => {
  test('opens the duplicate rather than leaving the rep on the original', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), quotes: [SOURCE()] });
    const created = await duplicateFirstQuote(page, f);

    await expect(page).toHaveURL(new RegExp('/quote/(?!' + Q + ')'));
    await expect.poll(() => page.url()).toContain('/quote/');
    expect(created.body.id).toBeTruthy();
    expect(f.errors).toEqual([]);
  });

  test('a purchaser does not get the quote action menu at all', async ({ page }) => {
    const f = await mockApp(page, {
      user: makeUser({ role: 'po_orderer' }),
      quotes: [SOURCE()],
    });
    await f.open('/quotes');

    await expect(page.getByRole('button', { name: 'Quote actions' })).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
});