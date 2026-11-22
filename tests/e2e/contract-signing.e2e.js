import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Contract signing — read-gate, signature modes and payment terms (Batch C2).
 *
 * public-flows covers the typed-signature happy path, already-signed quotes and
 * a failed submit. This batch covers the rest of /sign-contract/:id, pinned to
 * src/pages/SignContract.jsx: the read-confirmation gate, Draw/Type/Upload
 * modes and the exact Submit enable condition, the payment summary and its
 * 40/40/20 split, the rep signature block, the terms copy, the not-found state,
 * the recordQuoteView engagement write and the submit payload.
 *
 * Fully mocked; no production quote is read or written.
 */

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';

const quote = (extra = {}) => ({
  id: A,
  quote_number: 'TC-SIGN-A',
  customer_name: 'Alice Anderson',
  customer_email: 'alice@example.invalid',
  customer_address: '1 Front St',
  renovation_type: '3PC Bathroom',
  sales_rep_name: 'Fixture Rep',
  sales_rep_email: 'rep@example.invalid',
  store_name: 'Fixture Store',
  store_number: '7158',
  subtotal: 1000,
  tax_amount: 130,
  tax_rate: 13,
  total: 1130,
  ...extra,
});

async function openSigning(page, quoteData = quote()) {
  const f = await mockApp(page, {
    publicQuoteData: { quote: quoteData, services: [], materials: [] },
  });
  await f.open('/sign-contract/' + A);
  return f;
}

const submitButton = (page) => page.getByRole('button', { name: 'Submit Signed Contract' });
const readGate = (page) =>
  page.getByText('Please confirm you have read the contract above before signing.');

test.describe('Signing page — contract shell', () => {
  test('renders the contract for signing header', async ({ page }) => {
    const f = await openSigning(page);
    await expect(page.getByText('CONTRACT FOR SIGNING')).toBeVisible();
    await expect(page.getByText('Service Provider')).toBeVisible();
    await expect(page.getByText('Tricoast Renovations Ltd.')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('prompts the customer to read the full contract first', async ({ page }) => {
    const f = await openSigning(page);
    await expect(page.getByText('Full Contract — Please Read Before Signing')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('shows the 10-day cancellation terms', async ({ page }) => {
    const f = await openSigning(page);
    await expect(page.getByText(/You may cancel this agreement within/)).toBeVisible();
    await expect(page.getByText('10 days', { exact: false }).first()).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('records the contract view as quote engagement', async ({ page }) => {
    const f = await openSigning(page);
    const view = await f.waitForWrite((w) => w.fn === 'recordQuoteView');
    expect(view.body.view_type).toBe('contract');
    expect(view.body.action).toBe('start');
    expect(view.body.quote_id).toBe(A);
    expect(f.errors).toEqual([]);
  });

  test('shows Contract not found when the quote cannot be loaded', async ({ page }) => {
    const f = await mockApp(page, { publicQuoteData: {} });
    await f.open('/sign-contract/' + A);
    await expect(page.getByText('Contract not found.')).toBeVisible();
    await expect(submitButton(page)).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Signing page — payment summary', () => {
  test('renders subtotal, HST and total', async ({ page }) => {
    const f = await openSigning(page);
    await expect(page.getByText('Subtotal', { exact: true })).toBeVisible();
    await expect(page.getByText('1,000.00')).toBeVisible();
    await expect(page.getByText('HST (13%)')).toBeVisible();
    await expect(page.getByText('130.00')).toBeVisible();
    await expect(page.getByText('TOTAL')).toBeVisible();
    await expect(page.getByText('1,130.00').first()).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('splits the total into the 40 / 40 / 20 milestones', async ({ page }) => {
    const f = await openSigning(page);
    await expect(page.getByText('On Signing (40%)')).toBeVisible();
    await expect(page.getByText('Job Start (40%)')).toBeVisible();
    await expect(page.getByText('Completion (20%)')).toBeVisible();
    await expect(page.getByText('452.00').first()).toBeVisible();
    await expect(page.getByText('226.00')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('uses the quote tax rate in the HST label', async ({ page }) => {
    const f = await openSigning(page, quote({ tax_rate: 5, tax_amount: 50, total: 1050 }));
    await expect(page.getByText('HST (5%)')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Signing page — read gate', () => {
  test('asks for confirmation before the signature panel unlocks', async ({ page }) => {
    const f = await openSigning(page);
    await expect(readGate(page)).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('confirming the read hides the prompt', async ({ page }) => {
    const f = await openSigning(page);
    await page.getByRole('checkbox').check();
    await expect(readGate(page)).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('renders the read-confirmation statement', async ({ page }) => {
    const f = await openSigning(page);
    await expect(
      page.getByText(/I confirm that I have read and understood the full contract above/)
    ).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('nothing is submitted while the gate is unticked', async ({ page }) => {
    const f = await openSigning(page);
    await expect(submitButton(page)).toBeDisabled();
    expect(f.writes.filter((w) => w.fn === 'submitCustomerSignature')).toHaveLength(0);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Signing page — signature modes', () => {
  test('defaults to Draw mode with an empty signature', async ({ page }) => {
    const f = await openSigning(page);
    await page.getByRole('checkbox').check();
    await expect(page.getByText('Sign here with your mouse or finger')).toBeVisible();
    await expect(submitButton(page)).toBeDisabled();
    expect(f.errors).toEqual([]);
  });

  test('offers Draw, Type and Upload modes', async ({ page }) => {
    const f = await openSigning(page);
    await expect(page.getByRole('button', { name: '✏️ Draw' })).toBeVisible();
    await expect(page.getByRole('button', { name: '⌨️ Type' })).toBeVisible();
    await expect(page.getByRole('button', { name: '📎 Upload' })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('Type mode enables Submit only once a name is typed', async ({ page }) => {
    const f = await openSigning(page);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: '⌨️ Type' }).click();
    await expect(submitButton(page)).toBeDisabled();
    await page.getByPlaceholder('Type your full name here...').fill('Alice Anderson');
    await expect(submitButton(page)).toBeEnabled();
    await page.getByPlaceholder('Type your full name here...').fill('   ');
    await expect(submitButton(page)).toBeDisabled();
    expect(f.errors).toEqual([]);
  });

  test('switching modes clears the typed name', async ({ page }) => {
    const f = await openSigning(page);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: '⌨️ Type' }).click();
    await page.getByPlaceholder('Type your full name here...').fill('Alice Anderson');
    await page.getByRole('button', { name: '📎 Upload' }).click();
    await page.getByRole('button', { name: '⌨️ Type' }).click();
    await expect(page.getByPlaceholder('Type your full name here...')).toHaveValue('');
    expect(f.errors).toEqual([]);
  });

  test('Upload mode starts disabled and offers a signature file input', async ({ page }) => {
    const f = await openSigning(page);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: '📎 Upload' }).click();
    await expect(page.getByText('Upload a photo or scan of your signature (PNG, JPG)')).toBeVisible();
    await expect(page.locator('input[type="file"]')).toHaveCount(1);
    await expect(submitButton(page)).toBeDisabled();
    expect(f.errors).toEqual([]);
  });

  test('uploading a signature image enables Submit', async ({ page }) => {
    const f = await openSigning(page);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: '📎 Upload' }).click();
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );
    await page.locator('input[type="file"]').setInputFiles({
      name: 'signature.png',
      mimeType: 'image/png',
      buffer: png,
    });
    await expect(submitButton(page)).toBeEnabled();
    expect(f.errors).toEqual([]);
  });

  test('pre-fills the signature date with today', async ({ page }) => {
    const f = await openSigning(page);
    const today = new Date().toISOString().slice(0, 10);
    await expect(page.locator('input[type="date"]')).toHaveValue(today);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Signing page — rep signature block', () => {
  test('shows the rep signature when the rep has already signed', async ({ page }) => {
    const f = await openSigning(
      page,
      quote({
        rep_signature: 'data:image/png;base64,AAA',
        rep_signature_date: '2026-10-01',
        sales_rep_name: 'Fixture Rep',
      })
    );
    await expect(page.getByText('Service Provider Signature')).toBeVisible();
    await expect(page.getByText('Signed by: Fixture Rep')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('hides the rep signature block when the rep has not signed', async ({ page }) => {
    const f = await openSigning(page);
    await expect(page.getByText('Service Provider Signature')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Signing page — submission', () => {
  test('submits the typed signature with its date and printed name', async ({ page }) => {
    const f = await openSigning(page);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: '⌨️ Type' }).click();
    await page.getByPlaceholder('Type your full name here...').fill('Alice Anderson');
    await page.locator('input[type="date"]').fill('2026-11-20');
    await submitButton(page).click();

    const submit = await f.waitForWrite((w) => w.fn === 'submitCustomerSignature');
    expect(submit.body.quote_id).toBe(A);
    expect(submit.body.customer_printed_name).toBe('Alice Anderson');
    expect(submit.body.customer_signature_date).toBe('2026-11-20');
    expect(String(submit.body.customer_signature)).toMatch(/^data:image\/png/);
    expect(f.errors).toEqual([]);
  });

  test('shows the confirmation with the customer name after signing', async ({ page }) => {
    const f = await openSigning(page);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: '⌨️ Type' }).click();
    await page.getByPlaceholder('Type your full name here...').fill('Alice Anderson');
    await submitButton(page).click();

    await expect(page.getByRole('heading', { name: 'Contract Signed!' })).toBeVisible();
    await expect(page.getByText(/Your contract has been submitted/)).toBeVisible();
    await expect(page.getByText('Alice Anderson')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('notifies the assigned rep once the customer signs', async ({ page }) => {
    const f = await openSigning(page);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: '⌨️ Type' }).click();
    await page.getByPlaceholder('Type your full name here...').fill('Alice Anderson');
    await submitButton(page).click();

    await expect(page.getByRole('heading', { name: 'Contract Signed!' })).toBeVisible();
    const mail = await f.waitForWrite((w) => w.fn === 'sendEmail');
    expect(mail.body.to).toBe('rep@example.invalid');
    expect(String(mail.body.subject)).toContain('Please Sign the Contract');
    expect(f.errors).toEqual([]);
  });
});