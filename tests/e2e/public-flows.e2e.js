import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Customer portal, public quotes, and contract signing (Batch 10).
 *
 * Fully mocked against the real build. No production record is read or
 * written. Covers the three public-facing routes:
 *   - /public-quote/:id  (PublicQuoteView.jsx)
 *   - /sign-contract/:id (SignContract.jsx)
 *   - /customer-portal   (CustomerPortal.jsx)
 *
 * Assertions are pinned to real source behaviour:
 *  - PublicQuoteView calls getPublicQuoteData and renders the QUOTATION card
 *    (customer, scope, materials, total); on { error } or no quote it shows
 *    the "Quote Not Found" card. It records a view-start via recordQuoteView,
 *    hides optional services, and hides a dependent (child) service whose
 *    required parent is not on the quote (ServiceDependency rules).
 *  - SignContract calls getPublicQuoteData; a quote already carrying
 *    customer_signature shows "Contract Signed!" immediately. Otherwise the
 *    signature panel is locked until the read-confirm checkbox is ticked; a
 *    typed name enables Submit; submit calls submitCustomerSignature and on
 *    success shows "Contract Signed!". A failed submit surfaces an error.
 *  - CustomerPortal (inside AuthProvider, outside ProtectedRoute) lists the
 *    customer's quotes by email, and shows a login prompt when there is no
 *    session.
 */

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';

const publicQuote = (extra = {}) => ({
  id: A,
  customer_name: 'Alice',
  customer_email: 'alice@example.invalid',
  customer_phone: '4165550100',
  quote_number: 'TC-PUB-A',
  renovation_type: '3PC Bathroom',
  region: 'Ontario',
  sales_rep_name: 'Fixture Rep',
  sales_rep_email: 'rep@example.invalid',
  store_name: 'Fixture Store',
  quote_date: '2026-10-15',
  subtotal: 1000,
  total: 1130,
  tax_rate: 13,
  ...extra,
});

const pubService = (id, name, extra = {}) => ({
  id,
  line_item_name: name,
  description: name + ' description',
  is_optional: false,
  ...extra,
});

// ---------------------------------------------------------------------------
// Public quote view
// ---------------------------------------------------------------------------

test.describe('Public quote view', () => {
  test('renders the QUOTATION card with customer, scope, total, and quote number', async ({ page }) => {
    const f = await mockApp(page, {
      publicQuoteData: {
        quote: publicQuote(),
        services: [pubService('s1', 'Tub rough-in')],
        materials: [{ id: 'm1', material: 'Vanity', quantity: 1, unit_price: 300, total_price: 300 }],
      },
    });
    await f.open('/public-quote/' + A);

    await expect(page.getByText('QUOTATION')).toBeVisible();
    await expect(page.getByText('TC-PUB-A')).toBeVisible();
    await expect(page.getByText('Alice').first()).toBeVisible();
    await expect(page.getByText('Tub rough-in description')).toBeVisible();
    await expect(page.getByText('TOTAL', { exact: true })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('records a view-start via recordQuoteView on open', async ({ page }) => {
    const f = await mockApp(page, {
      publicQuoteData: { quote: publicQuote(), services: [], materials: [] },
    });
    await f.open('/public-quote/' + A);

    await expect(page.getByText('QUOTATION')).toBeVisible();
    await expect.poll(() => f.writes.filter((w) => w.fn === 'recordQuoteView' && w.body?.action === 'start').length).toBe(1);
    const view = f.writes.find((w) => w.fn === 'recordQuoteView' && w.body?.action === 'start');
    expect(view.body.view_type).toBe('quote');
    expect(view.body.quote_id).toBe(A);
    expect(f.errors).toEqual([]);
  });

  test('a not-found quote shows the Quote Not Found card, not the quotation', async ({ page }) => {
    const f = await mockApp(page, { publicQuoteData: { error: 'Quote not found' } });
    await f.open('/public-quote/' + A);

    // Heading, not getByText: the explanatory paragraph also starts with
    // "Quote not found", which made a text locator ambiguous.
    await expect(page.getByRole('heading', { name: 'Quote Not Found' })).toBeVisible();
    await expect(page.getByText('QUOTATION')).not.toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('hides optional services and parentless dependent services from the scope', async ({ page }) => {
    const f = await mockApp(page, {
      publicQuoteData: {
        quote: publicQuote(),
        services: [
          pubService('s1', 'Visible scope item', { service_number: 'NORMAL' }),
          pubService('s2', 'Optional hidden item', { is_optional: true }),
          pubService('s3', 'Dependent hidden item', { service_number: 'CHILD' }),
        ],
        materials: [],
      },
      db: {
        ServiceDependency: [
          { id: 'd1', service_number: 'CHILD', depends_on_service_number: 'PARENT', is_active: true },
        ],
      },
    });
    await f.open('/public-quote/' + A);

    await expect(page.getByText('Visible scope item description')).toBeVisible();
    await expect(page.getByText('Optional hidden item description')).not.toBeVisible();
    await expect(page.getByText('Dependent hidden item description')).not.toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Contract signing
// ---------------------------------------------------------------------------

test.describe('Contract signing', () => {
  test('a typed name + read confirmation submits the signature and shows Contract Signed', async ({ page }) => {
    const f = await mockApp(page, {
      publicQuoteData: { quote: publicQuote(), services: [pubService('s1', 'Tub rough-in')], materials: [] },
    });
    await f.open('/sign-contract/' + A);

    // Unlock the signature panel by confirming the contract has been read.
    await page.getByRole('checkbox').check();
    // Switch to typed-signature mode and provide a name.
    await page.getByText('⌨️ Type').click();
    await page.getByPlaceholder('Type your full name here...').fill('Alice Test');
    await page.getByRole('button', { name: 'Submit Signed Contract' }).click();

    await expect(page.getByRole('heading', { name: 'Contract Signed!' })).toBeVisible();
    await expect.poll(() => f.writes.filter((w) => w.fn === 'submitCustomerSignature').length).toBe(1);
    const submit = f.writes.find((w) => w.fn === 'submitCustomerSignature');
    expect(submit.body.customer_printed_name).toBe('Alice Test');
    expect(submit.body.quote_id).toBe(A);
    expect(f.errors).toEqual([]);
  });

  test('an already-signed quote shows the Contract Signed confirmation without a submit', async ({ page }) => {
    const f = await mockApp(page, {
      publicQuoteData: { quote: publicQuote({ customer_signature: 'data:image/png;base64,abc' }), services: [], materials: [] },
    });
    await f.open('/sign-contract/' + A);

    await expect(page.getByRole('heading', { name: 'Contract Signed!' })).toBeVisible();
    // No signature submission is attempted for an already-signed quote.
    expect(f.writes.filter((w) => w.fn === 'submitCustomerSignature')).toHaveLength(0);
    expect(f.errors).toEqual([]);
  });

  test('a failed signature submission surfaces an error and does not show the confirmation', async ({ page }) => {
    const f = await mockApp(page, {
      publicQuoteData: { quote: publicQuote(), services: [pubService('s1', 'Tub rough-in')], materials: [] },
      signatureFail: { status: 403, error: 'Quote is not in a signable state' },
    });
    await f.open('/sign-contract/' + A);

    await page.getByRole('checkbox').check();
    await page.getByText('⌨️ Type').click();
    await page.getByPlaceholder('Type your full name here...').fill('Alice Test');
    await page.getByRole('button', { name: 'Submit Signed Contract' }).click();

    await expect(page.getByText('Something went wrong while submitting. Please try again.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Contract Signed!' })).not.toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Customer portal
// ---------------------------------------------------------------------------

test.describe('Customer portal', () => {
  test('lists the logged-in customer quotes by email', async ({ page }) => {
    const f = await mockApp(page, {
      user: { id: 'cccccccccccccccccccccccc', email: 'alice@example.invalid', full_name: 'Alice', role: 'user', passcode_verified: true, region: 'Ontario' },
      quotes: [
        { id: A, customer_email: 'alice@example.invalid', customer_name: 'Alice', quote_number: 'TC-PORT-1', renovation_type: '3PC Bathroom', status: 'Sent', is_active: true, total: 1130, quote_date: '2026-10-15' },
      ],
    });
    await f.open('/customer-portal');

    await expect(page.getByRole('heading', { name: 'Customer Portal' })).toBeVisible();
    await expect(page.getByText('TC-PORT-1')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('shows a login prompt when there is no session', async ({ page }) => {
    const f = await mockApp(page, { noUser: true });
    await f.open('/customer-portal');

    await expect(page.getByText('Please log in to access your renovation quotes and project details.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log In' })).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});