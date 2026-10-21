import { test, expect } from '@playwright/test';

/**
 * Quotation page (Quote Builder) load regression.
 *
 * Covers the reported defect: Customer Information and Quote Details could come
 * up empty when a quote was opened or revisited, and only came back after a hard
 * refresh.
 *
 * Cause the suite guards against: the quote is cached under the shared React
 * Query key ['quote', id], and the screens that read it with Quote.filter({ id })
 * (Quote Preview, Material Order) cache an EMPTY array as a successful result
 * when the filter finds no rows. That entry counts as fresh for the app's default
 * 3-minute freshness, so React Query itself never refetches it. The Builder must
 * treat it as "not loaded yet", re-read once, and keep the loading state up
 * instead of rendering its blank initial form.
 *
 * All navigation here is in-app (SPA) on purpose: a full page load clears the
 * in-memory cache and would hide the defect.
 */

const QUOTE_ID = process.env.QUOTE_ID;

const CUSTOMER_SECTION = '[data-tour="customer-section"]';
const DETAILS_CARD = '[data-tour="quote-details"]';
const QUOTE_NUMBER_FIELD = `${DETAILS_CARD} input.font-mono`;
const CUSTOMER_EMAIL_FIELD = `${CUSTOMER_SECTION} input[type="email"]`;

/** Leaves the Builder for the Quotes list without a full page reload. */
async function backToQuotes(page) {
  await page.locator('button[title="Back to Quotes"]').click();
  const exitWithoutSaving = page.getByRole('button', { name: 'Exit without saving' });
  if (await exitWithoutSaving.isVisible().catch(() => false)) {
    await exitWithoutSaving.click();
  }
  await expect(page).toHaveURL(/\/quotes/);
}

/** Opens the quote under test from the Quotes list (real row click, SPA navigation). */
async function openQuoteFromList(page, quoteId) {
  const row = quoteId
    ? page.locator('table tbody tr').filter({ hasText: quoteId }).first()
    : page.locator('table tbody tr').first();
  await expect(row).toBeVisible();
  await row.click();
  await expect(page).toHaveURL(/\/quote\/[^/]+$/);
  return page.url().split('/quote/')[1];
}

/** Both sections must show the saved values — never the blank initial form. */
async function expectSectionsLoaded(page) {
  await expect(page.locator(DETAILS_CARD)).toBeVisible();
  await expect(page.locator(CUSTOMER_SECTION)).toBeVisible();
  await expect(page.locator(QUOTE_NUMBER_FIELD)).not.toHaveValue('');
  await expect(page.locator(CUSTOMER_EMAIL_FIELD)).not.toHaveValue('');
}

/**
 * The form is on screen but every field is empty. This is the exact state the
 * defect produced (a stuck blank form), so it must never be observed.
 */
async function expectNeverBlankForm(page) {
  const blank = await page.evaluate(([customerSel, emailSel, numberSel]) => {
    const formUp = !!document.querySelector(customerSel);
    if (!formUp) return false;
    const email = document.querySelector(emailSel)?.value || '';
    const number = document.querySelector(numberSel)?.value || '';
    return !email && !number;
  }, [CUSTOMER_SECTION, CUSTOMER_EMAIL_FIELD, QUOTE_NUMBER_FIELD]);
  expect(blank, 'blank Quote Details / Customer Information form rendered').toBe(false);
}

test.describe('Quote Builder load reliability', () => {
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

    // 1: create the production condition — the quote's filtered read returns no
    //    rows while the Preview visits it, so the shared key caches an empty
    //    successful result (fresh for 3 minutes, so nothing refetches it).
    await backToQuotes(page);
    let injectEmpty = true;
    await page.route(/\/entities\/Quote\?/, async (route) => {
      if (injectEmpty && route.request().method() === 'GET') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      }
      return route.continue();
    });
    const row = page.locator('table tbody tr').filter({ hasText: quoteId }).first();
    await row.locator('td').last().getByRole('button').first().click();
    await page.getByRole('menuitem', { name: 'Preview' }).click();
    await expect(page).toHaveURL(/\/quote-preview\//);

    // 2: stop faking reads and go back to the Builder for that same quote. The
    //    cached empty read is still fresh, so only the Builder's own re-read can
    //    fill the screen: it must do so without a refresh.
    injectEmpty = false;
    await backToQuotes(page);
    await openQuoteFromList(page, quoteId);
    await expectNeverBlankForm(page);
    await expectSectionsLoaded(page);
    await expectNeverBlankForm(page);
  });

  test('a quote that cannot be read shows an explicit state, never a blank form', async ({ page }) => {
    await page.goto('/quote/e2e-quote-does-not-exist');
    await expect(page.getByText(/not found|system is busy/i)).toBeVisible();
    await expect(page.locator(CUSTOMER_SECTION)).toHaveCount(0);
  });
});