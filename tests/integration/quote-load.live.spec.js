import { test, expect } from '@playwright/test';

/**
 * Quote Builder load reliability — LIVE BACKEND integration suite.
 *
 * NOT part of the mocked regression gate (playwright.traffic.config.js), which
 * is hermetic and runs in CI on every PR. This suite drives the real app and a
 * real quote, so it is opt-in and can only run against an explicitly configured
 * NON-PRODUCTION environment with a pre-authenticated session.
 *
 * Why it still exists: the mocked suite proves the client-side load/retry logic
 * deterministically, but it cannot prove that the real entity gateway, the real
 * session and the real record shape behave the same way. This is the coverage
 * that does — kept separate so a missing environment degrades to a clear SKIP,
 * never to a fake pass and never to a run against production.
 *
 * Required environment:
 *   PLAYWRIGHT_BASE_URL        Non-production URL of the app (e.g. a staging
 *                              clone or a preview/branch deployment).
 *   PLAYWRIGHT_STORAGE_STATE   Path to a Playwright storage-state JSON holding a
 *                              signed-in session for that environment
 *                              (npx playwright open <url> → sign in → save state).
 *   QUOTE_ID                   Id of a dedicated, saved, non-customer-facing
 *                              test quote in that environment.
 *
 * Run:
 *   PLAYWRIGHT_BASE_URL=… PLAYWRIGHT_STORAGE_STATE=… QUOTE_ID=… \
 *     npm run test:integration
 *
 * The suite SKIPS itself (with the reason printed) when any variable is absent,
 * and refuses to run against the production hosts. See ./README.md.
 */

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || '';
const STORAGE_STATE = process.env.PLAYWRIGHT_STORAGE_STATE || '';
const QUOTE_ID = process.env.QUOTE_ID || '';

const PRODUCTION_HOSTS = ['tricoast-os.base44.app', 'tricoast-os.com', 'www.tricoast-os.com'];

const CUSTOMER_SECTION = '[data-tour="customer-section"]';
const DETAILS_CARD = '[data-tour="quote-details"]';
const QUOTE_NUMBER_FIELD = `${DETAILS_CARD} input.font-mono`;
const CUSTOMER_EMAIL_FIELD = `${CUSTOMER_SECTION} input[type="email"]`;

// These checks share one real quote and one real session; running them out of
// order or in parallel would let one test observe another's navigation.
test.describe.configure({ mode: 'serial' });

function skipReason() {
  const missing = [];
  if (!BASE_URL) missing.push('PLAYWRIGHT_BASE_URL');
  if (!STORAGE_STATE) missing.push('PLAYWRIGHT_STORAGE_STATE');
  if (!QUOTE_ID) missing.push('QUOTE_ID');
  if (missing.length) {
    return `integration suite not run — set ${missing.join(', ')} (see tests/integration/README.md)`;
  }
  let host = '';
  try {
    host = new URL(BASE_URL).hostname;
  } catch {
    return `integration suite not run — PLAYWRIGHT_BASE_URL is not a valid URL`;
  }
  if (PRODUCTION_HOSTS.includes(host)) {
    return `integration suite refused — ${host} is a production host; point PLAYWRIGHT_BASE_URL at a non-production environment`;
  }
  return '';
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

/** Opens the test quote from the Quotes list (a real row click, in-app). */
async function openQuoteFromList(page, quoteId) {
  const row = page.locator('tbody tr').filter({ hasText: quoteId }).first();
  await expect(row).toBeVisible();
  await row.click();
  await expect(page).toHaveURL(/\/quote\/[^/?#]+/);
  return page.url().split('/quote/')[1].split(/[?#]/)[0];
}

/** Both sections must show the saved values — never the blank initial form. */
async function expectSectionsLoaded(page) {
  await expect(page.locator(DETAILS_CARD)).toBeVisible();
  await expect(page.locator(CUSTOMER_SECTION)).toBeVisible();
  await expect(page.locator(QUOTE_NUMBER_FIELD)).not.toHaveValue('');
  await expect(page.locator(CUSTOMER_EMAIL_FIELD)).not.toHaveValue('');
}

/** The form is up but every field is empty — the defect's exact symptom. */
async function expectNeverBlankForm(page) {
  const blank = await page.evaluate(
    ([customerSel, emailSel, numberSel]) => {
      if (!document.querySelector(customerSel)) return false;
      const value = (sel) => document.querySelector(sel)?.value || '';
      return !value(emailSel) && !value(numberSel);
    },
    [CUSTOMER_SECTION, CUSTOMER_EMAIL_FIELD, QUOTE_NUMBER_FIELD]
  );
  expect(blank, 'blank Quote Details / Customer Information form rendered').toBe(false);
}

test.beforeEach(() => {
  const reason = skipReason();
  test.skip(!!reason, reason);
});

test.describe('Quote Builder load reliability — live backend', () => {
  test('opens a saved quote with Quote Details and Customer Information filled', async ({ page }) => {
    await page.goto('/quotes');
    await openQuoteFromList(page, QUOTE_ID);
    await expectSectionsLoaded(page);
    await expectNeverBlankForm(page);
  });

  test('revisiting the same quote keeps both sections loaded (no refresh needed)', async ({ page }) => {
    await page.goto('/quotes');
    const quoteId = await openQuoteFromList(page, QUOTE_ID);
    await expectSectionsLoaded(page);

    for (let visit = 0; visit < 3; visit++) {
      await backToQuotes(page);
      await openQuoteFromList(page, quoteId);
      await expectSectionsLoaded(page);
      await expectNeverBlankForm(page);
    }
  });

  test('an empty cached quote read recovers by itself, without a refresh', async ({ page }) => {
    await page.goto('/quotes');
    const quoteId = await openQuoteFromList(page, QUOTE_ID);
    await expectSectionsLoaded(page);

    // Visit Material Order for the same quote, whose Quote.filter({ id }) read
    // shares the ['quote', id] cache key. An empty row set there is cached as a
    // SUCCESS, so the Builder must re-read instead of showing a blank form.
    await backToQuotes(page);
    const row = page.locator('tbody tr').filter({ hasText: quoteId }).first();
    await row.locator('button:has(svg.lucide-more-horizontal)').first().click();
    await page.getByRole('menuitem', { name: 'Material Order', exact: true }).click();
    await expect(page).toHaveURL(/\/material-order\//);

    await page.getByRole('button', { name: 'Back', exact: true }).first().click();
    await expect(page).toHaveURL(/\/quotes(\?|$)/);
    await openQuoteFromList(page, quoteId);

    await expectNeverBlankForm(page);
    await expectSectionsLoaded(page);
    await expectNeverBlankForm(page);
  });

  test('a quote that cannot be read shows an explicit state, never a blank form', async ({ page }) => {
    // A quote id that cannot resolve: the screen must state it, not open an
    // empty editable form the user could save over a real record.
    await page.goto('/quote/integration-quote-does-not-exist');
    await expect(page.getByText(/load this quote right now|quote not found|system is busy/i)).toBeVisible();
    await expect(page.locator(CUSTOMER_SECTION)).toHaveCount(0);
  });
});