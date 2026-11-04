import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';
import { makeQuote, makeUser, resetIds } from './lib/fixtures.mjs';

/**
 * Quotation page (Quote Builder) load regression — hermetic.
 *
 * Covers the reported defect: Customer Information and Quote Details could come
 * up empty when a quote was opened or revisited, and only came back after a hard
 * refresh.
 *
 * Cause the suite guards against: the quote is cached under the shared React
 * Query key ['quote', id], and the screens that read it with Quote.filter({ id })
 * (Material Order, Quote Preview) cache an EMPTY array as a successful result
 * when the filter finds no rows. That entry counts as fresh for the app's
 * 60-second freshness, so React Query itself never refetches it. The Builder
 * must treat it as "not loaded yet", re-read once, and keep a loading/error
 * state up instead of rendering its blank initial form
 * (src/lib/quoteLoad.js: usableQuoteRecord / shouldRetryEmptyQuote).
 *
 * All navigation after the first page load is in-app (SPA) on purpose: a full
 * page load clears the in-memory cache and would hide the defect. A marker on
 * window proves each flow stayed in one page load.
 *
 * Fully mocked: mockApp answers every /api/ call from in-memory fixtures and
 * aborts any non-localhost host, so no production record is ever read. The
 * live-backend counterpart of these checks lives in tests/integration (see
 * tests/integration/README.md) and is not part of the mocked gate.
 */

const QUOTE_ID = 'ql0000000000000000000001';
const UNREADABLE_ID = 'ql0000000000000000000901';
const UNRESOLVED_ID = 'ql0000000000000000000902';
const QUOTE_NUMBER = 'TC-3001';
const CUSTOMER_NAME = 'Load Fixture Customer';
const CUSTOMER_EMAIL = 'load.fixture@example.invalid';
const CUSTOMER_PHONE = '4165550111';
const SERVICE_NAME = 'Tub rough-in';
const MATERIAL_NAME = 'Porcelain floor tile';

const CUSTOMER_SECTION = '[data-tour="customer-section"]';
const DETAILS_CARD = '[data-tour="quote-details"]';
const SERVICES_SECTION = '[data-tour="services-section"]';
const MATERIALS_SECTION = '[data-tour="materials-section"]';
const QUOTE_NUMBER_FIELD = `${DETAILS_CARD} input.font-mono`;
const CUSTOMER_EMAIL_FIELD = `${CUSTOMER_SECTION} input[type="email"]`;
const CUSTOMER_PHONE_FIELD = `${CUSTOMER_SECTION} input[placeholder="(555) 555-5555"]`;
// Copy of the related-records notice while the line items are still loading.
const RELATED_LOADING = 'Loading related quote records';

test.beforeEach(() => resetIds());

/** One saved quote with the related records the Builder loads beside it. */
function fixtureSet() {
  return {
    user: makeUser({ role: 'admin' }),
    quotes: [
      makeQuote({
        id: QUOTE_ID,
        quote_number: QUOTE_NUMBER,
        customer_name: CUSTOMER_NAME,
        customer_email: CUSTOMER_EMAIL,
        customer_phone: CUSTOMER_PHONE,
        customer_address: '1 Fixture St',
        customer_city: 'Toronto',
        customer_postal_code: 'M1M1M1',
        renovation_type: '3PC Bathroom',
        status: 'New',
        is_active: true,
        quote_date: '2026-10-20',
      }),
    ],
    quoteReports: [{ id: 'qr-load-1', quote_id: QUOTE_ID, site_visit_date: '2026-10-15' }],
    serviceLineItems: [
      {
        id: 'svc-load-1',
        quote_id: QUOTE_ID,
        service_type: 'Plumbing',
        line_item_name: SERVICE_NAME,
        quantity: 1,
        unit_price: 500,
        total_price: 500,
        is_optional: false,
      },
    ],
    materialLineItems: [
      { id: 'mat-load-1', quote_id: QUOTE_ID, material: MATERIAL_NAME, material_allowance: 200 },
    ],
  };
}

/** The one seeded row on the Quotes list. */
function quoteRow(page) {
  return page.locator('tbody tr').filter({ hasText: QUOTE_NUMBER }).first();
}

/**
 * The row's overflow ("…") trigger.
 *
 * Selected by accessible name, not by icon class: lucide-react 0.475 exports
 * MoreHorizontal as an alias of the "ellipsis" icon, whose rendered class is
 * `lucide-ellipsis`, so `svg.lucide-more-horizontal` matches nothing and every
 * click here waited out the test timeout.
 */
function rowActionsTrigger(row) {
  return row.getByRole('button', { name: 'Quote actions' });
}

/** Runs one row action from the Quotes list (in-app navigation, no reload). */
async function clickRowAction(page, actionName) {
  const row = quoteRow(page);
  await expect(row).toBeVisible();
  await rowActionsTrigger(row).click();
  await page.getByRole('menuitem', { name: actionName, exact: true }).click();
}

/** Opens the quote from the Quotes list and returns its id from the URL. */
async function openQuoteFromList(page) {
  await clickRowAction(page, 'Open');
  await expect(page).toHaveURL(/\/quote\/[^/?#]+/);
  return page.url().split('/quote/')[1].split(/[?#]/)[0];
}

/** Leaves the Builder for the Quotes list without a full page reload. */
async function backToQuotes(page) {
  await page.locator('button[title="Back to Quotes"]').click();
  const exitWithoutSaving = page.getByRole('button', { name: 'Exit without saving' });
  if (await exitWithoutSaving.isVisible().catch(() => false)) {
    await exitWithoutSaving.click();
  }
  await expect(page).toHaveURL(/\/quotes(\?|$)/);
}

/** Both sections must show the SAVED values — never the blank initial form. */
async function expectSectionsLoaded(page) {
  await expect(page.locator(DETAILS_CARD)).toBeVisible();
  await expect(page.locator(CUSTOMER_SECTION)).toBeVisible();
  await expect(page.locator(QUOTE_NUMBER_FIELD)).toHaveValue(QUOTE_NUMBER);
  await expect(page.locator(CUSTOMER_EMAIL_FIELD)).toHaveValue(CUSTOMER_EMAIL);
  await expect(page.locator(CUSTOMER_PHONE_FIELD)).toHaveValue(CUSTOMER_PHONE);
}

/**
 * The form is on screen but every field is empty. This is the exact state the
 * defect produced (a stuck blank form), so it must never be observed. Returns
 * quietly when the form is not rendered at all.
 */
async function expectNeverBlankForm(page) {
  const blank = await page.evaluate(
    ([customerSel, emailSel, phoneSel, numberSel]) => {
      if (!document.querySelector(customerSel)) return false;
      const value = (sel) => document.querySelector(sel)?.value || '';
      return !value(emailSel) && !value(phoneSel) && !value(numberSel);
    },
    [CUSTOMER_SECTION, CUSTOMER_EMAIL_FIELD, CUSTOMER_PHONE_FIELD, QUOTE_NUMBER_FIELD]
  );
  expect(blank, 'blank Quote Details / Customer Information form rendered').toBe(false);
}

/**
 * Hold a matching GET until released, then hand it to the mock backend. Lets a
 * test observe the real loading state instead of racing it with a sleep.
 */
async function holdReads(page, urlPattern) {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route(urlPattern, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    await held;
    return route.fallback();
  });
  return () => release();
}

/** Marks this browser page; a full reload clears it, so it proves SPA-only. */
const markPageLoad = (page) => page.evaluate(() => { window.__quoteLoadMark = 'kept'; });
const pageLoadMark = (page) => page.evaluate(() => window.__quoteLoadMark || '');

test.describe('Quote Builder load reliability', () => {
  test('opens a saved quote with Quote Details and Customer Information populated', async ({ page }) => {
    const f = await mockApp(page, fixtureSet());

    // Hold the quote's own read so the page-level loading gate is observable.
    const releaseQuote = await holdReads(page, new RegExp(`/entities/Quote/${QUOTE_ID}(\\?|$)`));
    await f.open('/quote/' + QUOTE_ID);

    // Loading state: a spinner, never the blank initial form.
    await expect(page.locator('div.animate-spin').first()).toBeVisible();
    await expect(page.locator(DETAILS_CARD)).toHaveCount(0);
    await expectNeverBlankForm(page);

    releaseQuote();

    await expectSectionsLoaded(page);
    await expectNeverBlankForm(page);

    // Related records reach the screen, not just the quote record.
    await expect(page.locator(SERVICES_SECTION)).toContainText(SERVICE_NAME);
    await expect(page.locator(MATERIALS_SECTION)).toContainText(MATERIAL_NAME);
    expect(f.reads.some((r) => r.entity === 'ServiceLineItem' && r.q?.quote_id === QUOTE_ID)).toBe(true);
    expect(f.reads.some((r) => r.entity === 'MaterialLineItem' && r.q?.quote_id === QUOTE_ID)).toBe(true);

    // A related-records read in flight shows its loading notice while the saved
    // details stay on screen (saving paused), then clears on its own.
    await backToQuotes(page);
    const releaseServices = await holdReads(page, /\/entities\/ServiceLineItem(\/v2\/list)?(\?|$)/);
    await openQuoteFromList(page);
    await expect(page.getByText(RELATED_LOADING, { exact: false })).toBeVisible();
    await expect(page.locator(CUSTOMER_EMAIL_FIELD)).toHaveValue(CUSTOMER_EMAIL);
    releaseServices();
    await expect(page.getByText(RELATED_LOADING, { exact: false })).toHaveCount(0);
    await expect(page.locator(SERVICES_SECTION)).toContainText(SERVICE_NAME);

    expect(f.errors).toEqual([]);
  });

  test('revisiting the same quote keeps both sections loaded (no refresh needed)', async ({ page }) => {
    const f = await mockApp(page, fixtureSet());
    await f.open('/quotes');
    await markPageLoad(page);

    const quoteId = await openQuoteFromList(page);
    expect(quoteId).toBe(QUOTE_ID);
    await expectSectionsLoaded(page);

    for (let visit = 0; visit < 3; visit++) {
      await backToQuotes(page);
      expect(await openQuoteFromList(page)).toBe(QUOTE_ID);
      await expectSectionsLoaded(page);
      await expectNeverBlankForm(page);
    }

    // Every hop above stayed inside the one page load (a reload would clear it).
    expect(await pageLoadMark(page)).toBe('kept');
    expect(f.errors).toEqual([]);
  });

  test('an empty result cached under the shared quote key recovers without a refresh', async ({ page }) => {
    const f = await mockApp(page, fixtureSet());
    await f.open('/quotes');
    await markPageLoad(page);

    // A healthy first load, so a later failure cannot be blamed on bad fixtures.
    await openQuoteFromList(page);
    await expectSectionsLoaded(page);
    await backToQuotes(page);

    // 1: create the production condition — Material Order resolves the SAME
    //    ['quote', id] key with Quote.filter({ id }) and no rows come back, so an
    //    empty SUCCESS is cached and stays fresh for the whole freshness window.
    let poisoning = true;
    let poisonedReads = 0;
    await page.route(/\/entities\/Quote\?/, async (route) => {
      if (poisoning && route.request().method() === 'GET') {
        poisonedReads += 1;
        return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      }
      return route.fallback();
    });

    await clickRowAction(page, 'Material Order');
    await expect(page).toHaveURL(/\/material-order\//);
    await expect.poll(() => poisonedReads, { message: 'Material Order never cached the empty quote read' }).toBeGreaterThan(0);
    poisoning = false;

    // 2: stop faking reads and open the Builder for that same quote. The cached
    //    empty entry is still fresh, so only the Builder's own re-read can fill
    //    the screen: it must do so without a refresh.
    // Material Order renders only a spinner for the poisoned quote, so leave via
    // the app shell's Back control (always present, always history-back).
    await page.getByRole('button', { name: 'Back', exact: true }).first().click();
    await expect(page).toHaveURL(/\/quotes(\?|$)/);
    expect(await openQuoteFromList(page)).toBe(QUOTE_ID);

    await expectNeverBlankForm(page);
    await expectSectionsLoaded(page);
    await expectNeverBlankForm(page);

    // Recovered in the same page load, and by re-reading the record itself.
    expect(await pageLoadMark(page)).toBe('kept');
    const quoteReads = f.reads.filter((r) => r.entity === 'Quote' && r.suffix === QUOTE_ID).length;
    expect(quoteReads, 'the Builder must re-read the quote it was handed as empty').toBeGreaterThanOrEqual(2);

    expect(f.errors).toEqual([]);
  });

  test('a quote that cannot be read shows an explicit state, never a blank form', async ({ page }) => {
    const f = await mockApp(page, fixtureSet());

    // (a) the read fails outright (rate limit / network / no access).
    await page.route(new RegExp(`/entities/Quote/${UNREADABLE_ID}(\\?|$)`), async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'not found' }) });
    });
    await f.open('/quote/' + UNREADABLE_ID);
    await expect(page.getByText(/load this quote right now|system is busy/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
    await expect(page.locator(CUSTOMER_SECTION)).toHaveCount(0);
    await expectNeverBlankForm(page);

    // (b) the record resolves to nothing at all.
    await page.route(new RegExp(`/entities/Quote/${UNRESOLVED_ID}(\\?|$)`), async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      return route.fulfill({ status: 200, contentType: 'application/json', body: 'null' });
    });
    await f.open('/quote/' + UNRESOLVED_ID);
    await expect(page.getByText(/quote not found/i)).toBeVisible();
    await expect(page.locator(CUSTOMER_SECTION)).toHaveCount(0);
    await expectNeverBlankForm(page);
  });
});