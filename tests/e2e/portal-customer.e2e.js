import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Customer portal — the signed-in customer's own quotes, their payment
 * schedule, what they may download, and the engagement record.
 *
 * Grounded in src/pages/CustomerPortal.jsx:
 *  - Quotes are read with Quote.filter({ customer_email: user.email }) and then
 *    filtered to is_active !== false, so another customer's quote or a withdrawn
 *    one never renders.
 *  - A card header prints quote_number, status, renovation_type, quote_date and
 *    formatCurrency(total) (en-CA, no "$").
 *  - Expanding a card records a view session via recordQuoteView action 'start'
 *    and closing it records 'end'. The attachment/report/service/material reads
 *    are `enabled: isExpanded`, so nothing is fetched before the customer opens
 *    the card.
 *  - The payment schedule shows only rows with amount > 0, labelled Deposit /
 *    Progress Payment / Final Payment.
 *  - Optional services are hidden from "Services Included"; a zero-price service
 *    prints "—" instead of a price.
 *  - Documents load through getQuotePdfUrl / getContractPdfUrl.
 */

const customer = {
  id: 'cp-cust',
  email: 'customer@example.invalid',
  full_name: 'Pat Customer',
  role: 'user',
  passcode_verified: true,
  region: 'Ontario',
  first_sign_in_date: '2026-01-01',
};

const quotes = [
  {
    id: 'cq1', quote_number: 'CP-1001', customer_name: 'Pat Customer', customer_email: 'customer@example.invalid',
    renovation_type: '3PC Bathroom', status: 'Sent', is_active: true, is_deleted: false,
    customer_address: '5 Portal Lane', quote_date: '2026-10-01', notes: 'Work starts promptly at 8am.',
    customer_signature: 'signed', rep_signature: 'rep-signed', total: 1130,
  },
  {
    id: 'cq2', quote_number: 'CP-1002', customer_name: 'Pat Customer', customer_email: 'customer@example.invalid',
    renovation_type: 'Powder Room', status: 'New', is_active: false, is_deleted: false, total: 500,
  },
  {
    id: 'cq3', quote_number: 'CP-1003', customer_name: 'Someone Else', customer_email: 'other@example.invalid',
    renovation_type: '3PC Bathroom', status: 'Sold', is_active: true, is_deleted: false, total: 9000,
  },
];

const report = {
  id: 'crep1', quote_id: 'cq1',
  payment_1_amount: 300, payment_1_date: '2026-10-05', payment_1_verified: true,
  payment_2_amount: 400, payment_2_date: '2026-10-20', payment_2_verified: false,
  payment_3_amount: 0, payment_3_date: '',
};

const services = [
  { id: 'csv1', quote_id: 'cq1', line_item_name: 'Tub install', quantity: 1, total_price: 800, is_optional: false },
  { id: 'csv2', quote_id: 'cq1', line_item_name: 'Grab bar', quantity: 2, total_price: 0, is_optional: false },
  { id: 'csv3', quote_id: 'cq1', line_item_name: 'Optional upgrade', quantity: 1, total_price: 400, is_optional: true },
];

const materials = [
  { id: 'cmt1', quote_id: 'cq1', material: 'Porcelain tile', sku: 'PT-1', quantity: 40, total_allowance: 640, material_allowance: 16 },
];

const attachments = [
  { id: 'att1', quote_id: 'cq1', file_name: 'before-photo.jpg', file_type: 'image/jpeg', file_url: 'https://example.invalid/a.jpg' },
  { id: 'att2', quote_id: 'cq1', file_name: 'measurements.pdf', file_type: 'application/pdf', file_url: 'https://example.invalid/b.pdf' },
];

async function openPortal(page, overrides = {}) {
  const app = await mockApp(page, {
    user: customer,
    quotes,
    serviceLineItems: services,
    materialLineItems: materials,
    quoteAttachments: attachments,
    quoteReports: [report],
    ...overrides,
  });
  await app.open('/customer-portal');
  await expect(page.getByRole('heading', { name: 'Customer Portal' })).toBeVisible();
  return app;
}

const expandFirstQuote = (page) => page.getByRole('button', { name: /CP-1001/ }).click();

test.describe('Customer portal — quote list', () => {
  test('greets the signed-in customer by name', async ({ page }) => {
    await openPortal(page);
    await expect(page.getByText('Welcome, Pat Customer')).toBeVisible();
  });

  test('renders the quotes and comparison sections', async ({ page }) => {
    await openPortal(page);
    await expect(page.getByText('Your Quotes & Contracts')).toBeVisible();
    await expect(page.getByText('Compare a Competing Quote')).toBeVisible();
  });

  test('shows the quote number, status and renovation type', async ({ page }) => {
    await openPortal(page);
    await expect(page.getByText('CP-1001')).toBeVisible();
    await expect(page.getByText('Sent', { exact: true })).toBeVisible();
    await expect(page.getByText('3PC Bathroom')).toBeVisible();
  });

  test('shows the quote total in en-CA currency', async ({ page }) => {
    await openPortal(page);
    await expect(page.getByText('1,130.00')).toBeVisible();
  });

  test('a withdrawn quote is hidden from the customer', async ({ page }) => {
    await openPortal(page);
    await expect(page.getByText('CP-1002')).toHaveCount(0);
  });

  test('another customer’s quote is never shown', async ({ page }) => {
    await openPortal(page);
    await expect(page.getByText('CP-1003')).toHaveCount(0);
    await expect(page.getByText('9,000.00')).toHaveCount(0);
  });

  test('reads only the signed-in customer’s quotes', async ({ page }) => {
    const app = await openPortal(page);
    const read = app.reads.find((r) => r.entity === 'Quote');
    expect(read.q).toEqual({ customer_email: 'customer@example.invalid' });
  });

  test('a customer with no quotes sees the empty state', async ({ page }) => {
    await openPortal(page, { quotes: [] });
    await expect(page.getByText('No quotes found for your account.')).toBeVisible();
  });
});

test.describe('Customer portal — engagement tracking', () => {
  test('opening a quote records the start of a view', async ({ page }) => {
    const app = await openPortal(page);
    await expandFirstQuote(page);
    const call = await app.waitForWrite((w) => w.fn === 'recordQuoteView' && w.body?.action === 'start');
    expect(call.body.quote_id).toBe('cq1');
    expect(call.body.quote_number).toBe('CP-1001');
    expect(call.body.session_id).toBeTruthy();
  });

  test('closing a quote records the end of the same session', async ({ page }) => {
    const app = await openPortal(page);
    await expandFirstQuote(page);
    const started = await app.waitForWrite((w) => w.fn === 'recordQuoteView' && w.body?.action === 'start');
    await expandFirstQuote(page);
    const ended = await app.waitForWrite((w) => w.fn === 'recordQuoteView' && w.body?.action === 'end');
    expect(ended.body.session_id).toBe(started.body.session_id);
  });

  test('nothing about the quote is read before the customer opens it', async ({ page }) => {
    const app = await openPortal(page);
    expect(app.reads.some((r) => r.entity === 'QuoteAttachment')).toBeFalsy();
    expect(app.reads.some((r) => r.entity === 'ServiceLineItem')).toBeFalsy();
  });

  test('opening the quote loads its attachments', async ({ page }) => {
    const app = await openPortal(page);
    await expandFirstQuote(page);
    await expect.poll(() => app.reads.some((r) => r.entity === 'QuoteAttachment')).toBeTruthy();
  });
});

test.describe('Customer portal — expanded detail', () => {
  const openExpanded = async (page, overrides) => {
    await openPortal(page, overrides);
    await expandFirstQuote(page);
  };

  test('shows the project address', async ({ page }) => {
    await openExpanded(page);
    await expect(page.getByText('5 Portal Lane')).toBeVisible();
  });

  test('shows the payment schedule with only non-zero payments', async ({ page }) => {
    await openExpanded(page);
    await expect(page.getByText('Deposit')).toBeVisible();
    await expect(page.getByText('Progress Payment')).toBeVisible();
    await expect(page.getByText('Final Payment')).toHaveCount(0);
  });

  test('prints each payment amount', async ({ page }) => {
    await openExpanded(page);
    await expect(page.getByText('300.00')).toBeVisible();
    await expect(page.getByText('400.00')).toBeVisible();
  });

  test('shows the project notes', async ({ page }) => {
    await openExpanded(page);
    await expect(page.getByText('Work starts promptly at 8am.')).toBeVisible();
  });

  test('shows the signature state of both parties', async ({ page }) => {
    await openExpanded(page);
    await expect(page.getByText('Signed by you')).toBeVisible();
    await expect(page.getByText('Signed by consultant')).toBeVisible();
  });

  test('an unsigned contract reads as awaiting the customer', async ({ page }) => {
    await openExpanded(page, {
      quotes: [{ ...quotes[0], customer_signature: '', rep_signature: '' }, quotes[1], quotes[2]],
    });
    await expect(page.getByText('Awaiting your signature')).toBeVisible();
    await expect(page.getByText('Awaiting consultant signature')).toBeVisible();
  });

  test('services included list only the billable, non-optional lines', async ({ page }) => {
    await openExpanded(page);
    await expect(page.getByText('Tub install')).toBeVisible();
    await expect(page.getByText('Grab bar')).toBeVisible();
    await expect(page.getByText('Optional upgrade')).toHaveCount(0);
  });

  test('a zero-priced service prints a dash instead of 0.00', async ({ page }) => {
    await openExpanded(page);
    const row = page.getByRole('row', { name: /Grab bar/ });
    await expect(row).toContainText('—');
  });

  test('materials show their allowance and SKU', async ({ page }) => {
    await openExpanded(page);
    await expect(page.getByText('Porcelain tile')).toBeVisible();
    await expect(page.getByText('SKU: PT-1')).toBeVisible();
    await expect(page.getByText('640.00')).toBeVisible();
  });

  test('attachments are listed as documents and photos', async ({ page }) => {
    await openExpanded(page);
    await expect(page.getByText('Documents & Photos')).toBeVisible();
    await expect(page.getByText('before-photo.jpg')).toBeVisible();
    await expect(page.getByText('measurements.pdf')).toBeVisible();
  });

  test('the Quote PDF button asks the backend for the document', async ({ page }) => {
    const app = await openPortal(page, { quotes, serviceLineItems: services, materialLineItems: materials });
    await expandFirstQuote(page);
    const navigation = page.waitForEvent('popup').catch(() => null);
    await page.getByRole('button', { name: 'Quote PDF' }).click();
    const call = await app.waitForWrite((w) => w.fn === 'getQuotePdfUrl');
    expect(call.body).toEqual({ quote_id: 'cq1' });
    await navigation;
  });

  test('the Contract PDF button asks the backend for the contract', async ({ page }) => {
    const app = await openPortal(page, { quotes, serviceLineItems: services, materialLineItems: materials });
    await expandFirstQuote(page);
    const navigation = page.waitForEvent('popup').catch(() => null);
    await page.getByRole('button', { name: 'Contract PDF' }).click();
    const call = await app.waitForWrite((w) => w.fn === 'getContractPdfUrl');
    expect(call.body).toEqual({ quote_id: 'cq1' });
    await navigation;
  });

  test('a quote with no attachments shows no documents block', async ({ page }) => {
    await openPortal(page, { quoteAttachments: [] });
    await expandFirstQuote(page);
    await expect(page.getByText('Documents & Photos')).toHaveCount(0);
  });
});