import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Failure handling (Batch 9) — 429 on writes, network failures, partial
 * saves, concurrent edits / no silent loss, repeated clicks.
 *
 * Fully mocked against the real build. No production record is read or
 * written. Every assertion is pinned to real source behaviour:
 *
 *  - QuoteBuilder.saveQuote (src/pages/QuoteBuilder.jsx):
 *      • savingLockRef mutex (line 498) prevents a second save from the same
 *        session overlapping the first; the Save button is disabled while
 *        `saving` is true (line 1656).
 *      • On a rate-limit error the catch (line 744) shows the toast "The
 *        system is busy…" and does NOT auto-retry the write (React Query
 *        mutations: retry:false, src/lib/query-client.js). Edits stay on
 *        screen; the record is not duplicated.
 *      • On any other error the toast is "Save failed — please try again";
 *        edits stay on screen (no silent revert).
 *      • A partial save (Quote PUT succeeds, saveQuoteLineItems throws)
 *        surfaces the same error toast and leaves the Quote mutated; a
 *        manual retry re-runs both steps and succeeds.
 *  - query-client.js: mutations are never retried (retry:false), so a failed
 *    write is exactly one PUT — the opposite of an unbounded retry loop.
 *
 * The mock harness was extended with count-based write-failure injection
 * (quotePutFailCount / quotePutErrorStatus / quotePutDelayMs /
 * quotePutAbortCount / saveLineItemsFailCount) so each test can fail the
 * first N attempts then let a retry succeed.
 */

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';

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
  sales_rep_name: 'Fixture Rep',
  sales_rep_email: 'rep@example.invalid',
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

const service = (id, quoteId, name) => ({
  id,
  quote_id: quoteId,
  service_type: 'Plumbing',
  line_item_name: name,
  quantity: 1,
  unit_price: 500,
  total_price: 500,
  is_optional: false,
  is_custom: false,
  approval_status: 'Approved',
});

const emailInput = (page) => page.locator('[data-tour="customer-section"] input[type="email"]');
const saveBtn = (page) => page.locator('[data-tour="save-quote-btn"]');

async function waitForReady(page) {
  await expect(emailInput(page)).toHaveValue('alice@example.invalid');
  await expect(page.getByText('Loading related quote records', { exact: false })).toBeHidden();
}

const baseFixtures = (overrides = {}) => ({
  quotes: [quote(A, 'Alice')],
  quoteReports: [{ id: 'r1', quote_id: A, site_visit_date: '2026-10-15', p3_verified: false }],
  serviceLineItems: [service('sl1', A, 'Tub rough-in')],
  ...overrides,
});

const quotePuts = (f) => f.writes.filter((w) => w.entity === 'Quote' && w.method === 'PUT');
const lineItemSaves = (f) => f.writes.filter((w) => w.fn === 'saveQuoteLineItems');
const quoteCreates = (f) => f.writes.filter((w) => w.entity === 'Quote' && w.method === 'POST' && !w.fn);

// ---------------------------------------------------------------------------
// 429 on writes
// ---------------------------------------------------------------------------

test.describe('Failure handling — 429 on writes', () => {
  test('a 429 on Quote PUT is not retried: one PUT, input preserved, no duplicate record', async ({ page }) => {
    const f = await mockApp(page, baseFixtures({ quotePutFailCount: 1, quotePutErrorStatus: 429 }));
    await f.open('/quote/' + A);
    await waitForReady(page);

    await emailInput(page).fill('edited@example.invalid');
    await saveBtn(page).click();

    // The rate-limit toast appears (and no auto-retry is scheduled).
    await expect(page.getByText('system is busy', { exact: false })).toBeVisible();
    await expect.poll(() => quotePuts(f).length).toBe(1);

    // The write is NOT retried automatically (mutations: retry:false).
    await page.waitForTimeout(2500);
    expect(quotePuts(f)).toHaveLength(1);
    // No duplicate record was created.
    expect(quoteCreates(f)).toHaveLength(0);
    expect(f.db.Quote).toHaveLength(1);
    // The user's edit is preserved on screen (not silently lost).
    await expect(emailInput(page)).toHaveValue('edited@example.invalid');
    // The record was not mutated (the harness skips mutation on the 429).
    expect(f.db.Quote[0].customer_email).toBe('alice@example.invalid');
    expect(f.errors).toEqual([]);
  });

  test('a 429 on write then a manual retry succeeds and persists the edit', async ({ page }) => {
    const f = await mockApp(page, baseFixtures({ quotePutFailCount: 1, quotePutErrorStatus: 429 }));
    await f.open('/quote/' + A);
    await waitForReady(page);

    await emailInput(page).fill('edited@example.invalid');
    await saveBtn(page).click();
    await expect(page.getByText('system is busy', { exact: false })).toBeVisible();
    await expect.poll(() => quotePuts(f).length).toBe(1);

    // The rate-limit window has cleared; a manual save now succeeds.
    await saveBtn(page).click();
    await expect(page.getByText('Quote saved successfully', { exact: false })).toBeVisible();
    await expect.poll(() => quotePuts(f).length).toBe(2);
    expect(quotePuts(f).every((w) => w.body?.customer_email === 'edited@example.invalid')).toBe(true);
    expect(f.db.Quote[0].customer_email).toBe('edited@example.invalid');
    expect(f.errors).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Network failures and timeouts
// ---------------------------------------------------------------------------

test.describe('Failure handling — network failures', () => {
  test('an aborted (network-drop) Quote PUT shows a clear error and a retry succeeds', async ({ page }) => {
    const f = await mockApp(page, baseFixtures({ quotePutAbortCount: 1 }));
    await f.open('/quote/' + A);
    await waitForReady(page);

    await emailInput(page).fill('edited@example.invalid');
    await saveBtn(page).click();

    // A genuine network failure surfaces the generic failure toast.
    await expect(page.getByText('Save failed — please try again', { exact: false })).toBeVisible();
    await expect.poll(() => quotePuts(f).length).toBe(1);
    // The edit is preserved, not silently lost.
    await expect(emailInput(page)).toHaveValue('edited@example.invalid');

    // The network has recovered; a retry succeeds.
    await saveBtn(page).click();
    await expect(page.getByText('Quote saved successfully', { exact: false })).toBeVisible();
    await expect.poll(() => quotePuts(f).length).toBe(2);
    expect(f.db.Quote[0].customer_email).toBe('edited@example.invalid');
    expect(f.errors).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Partial saves
// ---------------------------------------------------------------------------

test.describe('Failure handling — partial saves', () => {
  test('Quote PUT succeeds but line-item save fails: error reported, retry completes', async ({ page }) => {
    const f = await mockApp(page, baseFixtures({ saveLineItemsFailCount: 1 }));
    await f.open('/quote/' + A);
    await waitForReady(page);

    await emailInput(page).fill('edited@example.invalid');
    await saveBtn(page).click();

    // The Quote PUT succeeded (record mutated) but saveQuoteLineItems threw, so
    // the catch surfaces the failure. The builder prefers the server's own
    // message when the error carries one, so the toast shows that text.
    await expect(page.getByText('simulated line-item save failure', { exact: false })).toBeVisible();
    await expect.poll(() => quotePuts(f).length).toBe(1);
    await expect.poll(() => lineItemSaves(f).length).toBe(1);
    // Partial save: the Quote record WAS updated…
    expect(f.db.Quote[0].customer_email).toBe('edited@example.invalid');
    // …but the user's edit is still on screen for an explicit retry.
    await expect(emailInput(page)).toHaveValue('edited@example.invalid');

    // Retry: both the Quote PUT and the line-item save now succeed.
    await saveBtn(page).click();
    await expect(page.getByText('Quote saved successfully', { exact: false })).toBeVisible();
    await expect.poll(() => quotePuts(f).length).toBe(2);
    await expect.poll(() => lineItemSaves(f).length).toBe(2);
    expect(f.db.Quote[0].customer_email).toBe('edited@example.invalid');
    expect(f.errors).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Concurrent edits / repeated clicks
// ---------------------------------------------------------------------------

test.describe('Failure handling — repeated clicks & concurrent saves', () => {
  test('repeated save clicks fire only one PUT (synchronous mutex) and the button is disabled in flight', async ({ page }) => {
    const f = await mockApp(page, baseFixtures({ quotePutDelayMs: 1500 }));
    await f.open('/quote/' + A);
    await waitForReady(page);

    await emailInput(page).fill('edited@example.invalid');

    // Fire two synchronous clicks before React can re-render, so the second
    // click reaches saveQuote while the first is still in flight. The mutex
    // (savingLockRef, line 498) must reject the second — not the disabled
    // attribute, which only applies after re-render.
    await page.evaluate(() => {
      const b = document.querySelector('[data-tour="save-quote-btn"]');
      b.click();
      b.click();
    });

    // The Save button is disabled while the save is in flight.
    await expect(saveBtn(page)).toBeDisabled();

    await expect(page.getByText('Quote saved successfully', { exact: false })).toBeVisible();
    await expect.poll(() => quotePuts(f).length).toBe(1);
    // Only one Quote PUT — the second click was suppressed by the mutex.
    expect(quotePuts(f)).toHaveLength(1);
    expect(f.db.Quote[0].customer_email).toBe('edited@example.invalid');
    expect(f.errors).toEqual([]);
  });

  test('a conflict (409) on write preserves edits and surfaces an error (no silent loss)', async ({ page }) => {
    const f = await mockApp(page, baseFixtures({ quotePutFailCount: 1, quotePutErrorStatus: 409 }));
    await f.open('/quote/' + A);
    await waitForReady(page);

    await emailInput(page).fill('edited@example.invalid');
    await saveBtn(page).click();

    // A conflict is surfaced as an error, not silently swallowed. The mock's 409
    // body is a traffic/limit phrase, and saveQuote routes rate-limit errors to
    // the explicit "system is busy, edits kept" copy (isRateLimitError matches
    // 'traffic volume' / 'limit exceeded'), so that is the message the user sees.
    await expect(
      page.getByText('The system is busy. Your edits remain on screen', { exact: false }),
    ).toBeVisible();
    await expect.poll(() => quotePuts(f).length).toBe(1);
    // The user's edits are NOT silently lost to the stale server value.
    await expect(emailInput(page)).toHaveValue('edited@example.invalid');
    expect(f.db.Quote[0].customer_email).toBe('alice@example.invalid');
    expect(f.errors).toEqual([]);
  });
});