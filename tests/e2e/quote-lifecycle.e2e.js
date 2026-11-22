import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Quote lifecycle — status transitions, role gating, approval/rejection,
 * save failures, and persistence (Batch 4).
 *
 * Fully mocked against the real build. Covers the parts of the lifecycle NOT
 * already covered by lifecycle-ui.e2e.js (which only tests the Auto-Archived
 * tab server filter + reactivateQuote invocation). No production record is
 * read or written.
 *
 * Status gating rules verified (QuoteStatusSelect.jsx + QuoteBuilder.saveQuote):
 *  - "Sold" / "Sold Paid in Full" are disabled in the status dropdown until the
 *    contract is signed OR the user is an admin (soldAllowed = isAdmin || signed).
 *  - "Sent" is disabled while custom line items are pending approval.
 *  - Selecting a status only stages it locally; the Quote PUT that persists it
 *    fires from the Save button (saveQuote). A failed PUT surfaces a toast and
 *    leaves the record unchanged.
 *
 * Approval flow (QuoteApprovalsTab.jsx):
 *  - Reject → Quote.update PUT (approval_status='rejected') + notifyApprovalDecision.
 *  - Approve → navigates to /quote-preview/:id?approve=true (admin reviews there).
 *  - Sales managers with managed_regions only see quotes in their regions.
 */

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb';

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

const service = (id, quoteId, name, extra = {}) => ({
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
  ...extra,
});

const emailInput = (page) => page.locator('[data-tour="customer-section"] input[type="email"]');

async function waitForReady(page) {
  await expect(emailInput(page)).toHaveValue('alice@example.invalid');
  await expect(page.getByText('Loading related quote records', { exact: false })).toBeHidden();
}

const baseFixtures = (overrides = {}) => ({
  quotes: [quote(A, 'Alice', overrides.quote)],
  quoteReports: [{ id: 'r1', quote_id: A, site_visit_date: '2026-10-15', p3_verified: false }],
  serviceLineItems: [service('sl1', A, 'Tub rough-in')],
  ...overrides.extra,
});

// ----------------------------------------------------------------------------
// QuoteBuilder — status transitions & role gating
// ----------------------------------------------------------------------------

test.describe('Quote Builder — status transitions', () => {
  test('New → Sent is persisted via a Quote PUT on Save', async ({ page }) => {
    const f = await mockApp(page, baseFixtures());
    await f.open('/quote/' + A);
    await waitForReady(page);

    // Open the status dropdown. Its trigger carries an explicit aria-label
    // ("Quote status") because role=combobox takes its accessible name from the
    // author, never from the value text it displays.
    await page.getByRole('combobox', { name: 'Quote status' }).click();
    await page.getByRole('option', { name: 'Sent' }).click();

    await page.locator('[data-tour="save-quote-btn"]').click();

    const put = await f.waitForWrite((w) => w.entity === 'Quote' && w.method === 'PUT' && w.body?.status === 'Sent');
    expect(put.body.status).toBe('Sent');
    expect(f.errors).toEqual([]);
  });

  test('the status change survives a reload (persistence)', async ({ page }) => {
    const f = await mockApp(page, baseFixtures());
    await f.open('/quote/' + A);
    await waitForReady(page);

    await page.getByRole('combobox', { name: 'Quote status' }).click();
    await page.getByRole('option', { name: 'Sent' }).click();
    await page.locator('[data-tour="save-quote-btn"]').click();
    await expect.poll(
      () => f.writes.filter((w) => w.entity === 'Quote' && w.method === 'PUT' && w.body?.status === 'Sent').length,
    ).toBe(1);

    // Reopen the quote — the harness mutated the in-memory record on the PUT,
    // so the reloaded status dropdown now shows "Sent".
    await f.open('/quote/' + A);
    await waitForReady(page);
    await expect(page.getByRole('combobox', { name: 'Quote status' })).toContainText('Sent');
    expect(f.errors).toEqual([]);
  });

  test('Sold is disabled for a non-admin when the contract is not signed', async ({ page }) => {
    const f = await mockApp(page, baseFixtures({ extra: { user: { role: 'user' } } }));
    await f.open('/quote/' + A);
    await waitForReady(page);

    await page.getByRole('combobox', { name: 'Quote status' }).click();
    // Sold option is present but disabled (contract not signed, non-admin).
    // Scope to the dropdown that is actually open: the status control renders a
    // second, closed copy of its items in the DOM, so an unscoped option lookup
    // is ambiguous.
    await expect(
      page.locator('[data-radix-popper-content-wrapper]:visible').getByRole('option', { name: 'Sold', exact: true }),
    ).toHaveAttribute('data-disabled');
    // No PUT issued — the gate is client-side.
    const quotePuts = f.writes.filter((w) => w.entity === 'Quote' && w.method === 'PUT');
    expect(quotePuts).toHaveLength(0);
    expect(f.errors).toEqual([]);
  });

  test('an admin can select Sold without a signed contract (role override)', async ({ page }) => {
    const f = await mockApp(page, baseFixtures()); // default user is admin
    await f.open('/quote/' + A);
    await waitForReady(page);

    await page.getByRole('combobox', { name: 'Quote status' }).click();
    // Only the open dropdown's items are real: the status control also renders a
    // closed copy of the same items in the DOM.
    const soldOption = page
      .locator('[data-radix-popper-content-wrapper]:visible')
      .getByRole('option', { name: 'Sold', exact: true });
    await expect(soldOption).toBeVisible();
    // Admin override → Sold is enabled even without a signed contract.
    await expect(soldOption).not.toHaveAttribute('data-disabled');
    expect(f.errors).toEqual([]);
  });

  test('Sent is disabled while a custom line item is pending approval', async ({ page }) => {
    const f = await mockApp(
      page,
      baseFixtures({
        extra: {
          serviceLineItems: [
            service('sl1', A, 'Tub rough-in'),
            service('sl2', A, 'Custom niche', { is_custom: true, approval_status: 'Pending' }),
          ],
        },
      }),
    );
    await f.open('/quote/' + A);
    await waitForReady(page);

    await page.getByRole('combobox', { name: 'Quote status' }).click();
    await expect(page.getByRole('option', { name: 'Sent' })).toHaveAttribute('data-disabled');
    const quotePuts = f.writes.filter((w) => w.entity === 'Quote' && w.method === 'PUT');
    expect(quotePuts).toHaveLength(0);
    expect(f.errors).toEqual([]);
  });
});

// ----------------------------------------------------------------------------
// QuoteBuilder — save failure handling
// ----------------------------------------------------------------------------

test.describe('Quote Builder — save failures', () => {
  test('a failed Quote PUT surfaces an error toast and leaves the record unchanged', async ({ page }) => {
    const f = await mockApp(page, baseFixtures({ extra: { quotePutError: 500 } }));
    await f.open('/quote/' + A);
    await waitForReady(page);

    await page.getByRole('combobox', { name: 'Quote status' }).click();
    await page.getByRole('option', { name: 'Sent' }).click();
    await page.locator('[data-tour="save-quote-btn"]').click();

    // saveQuote prefers the server's own error text; the generic copy is only the
    // fallback when the response carries no message.
    await expect(page.getByText('simulated save failure', { exact: false })).toBeVisible();
    // A PUT was attempted…
    const puts = f.writes.filter((w) => w.entity === 'Quote' && w.method === 'PUT');
    expect(puts.length).toBeGreaterThan(0);
    // …but the harness skipped the mutation, so the record is still New.
    expect(f.db.Quote[0].status).toBe('New');
    expect(f.errors).toEqual([]);
  });
});

// ----------------------------------------------------------------------------
// Approvals — quote approval / rejection & role-scoped visibility
// ----------------------------------------------------------------------------

const pendingQuote = (id, name, extra = {}) =>
  quote(id, name, {
    approval_status: 'pending_approval',
    approval_requested_at: '2026-10-20T01:00:00Z',
    ...extra,
  });

test.describe('Approvals — quote approval flow', () => {
  test('Reject persists approval_status=rejected and notifies the requester', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [pendingQuote(A, 'Alice', { sales_rep_email: 'rep@example.invalid' })],
    });
    await f.open('/approvals');

    // The approvals list renders a desktop table and a mobile card list.
    const table = page.getByRole('table');
    await expect(table.getByText('TC-FIX-' + A.toUpperCase())).toBeVisible();
    await table
      .getByRole('row')
      .filter({ hasText: 'Alice' })
      .getByRole('button', { name: 'Reject', exact: true })
      .click();
    await expect(page.getByRole('button', { name: 'Confirm Rejection' })).toBeVisible();
    await page.getByRole('button', { name: 'Confirm Rejection' }).click();

    const put = await f.waitForWrite((w) => w.entity === 'Quote' && w.method === 'PUT' && w.body?.approval_status === 'rejected');
    expect(put.body.approved_by).toBeTruthy();
    const notify = f.writes.find((w) => w.fn === 'notifyApprovalDecision' && w.body?.decision === 'rejected');
    expect(notify).toBeTruthy();
    expect(notify.body.requester_email).toBe('rep@example.invalid');
    expect(f.errors).toEqual([]);
  });

  test('Approve routes the admin to the quote preview with the approve flag', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [pendingQuote(A, 'Alice', { sales_rep_email: 'rep@example.invalid' })],
    });
    await f.open('/approvals');

    // Scope to the pending quote's row and match the button exactly: the bare
    // name also matches the "Approvals" tab, which only re-renders the page.
    await page
      .getByRole('row')
      .filter({ hasText: 'Alice' })
      .getByRole('button', { name: 'Approve', exact: true })
      .click();
    await expect(page).toHaveURL(/\/quote-preview\/a{24}/);
    await expect(page).toHaveURL(/approve=true/);
  });

  test('a sales manager only sees pending quotes in their managed regions', async ({ page }) => {
    const f = await mockApp(page, {
      user: { role: 'sales_manager', managed_regions: ['Ontario'] },
      quotes: [
        pendingQuote(A, 'Alice Ontario', { region: 'Ontario' }),
        pendingQuote(B, 'Bob Vancouver', { region: 'British Columbia' }),
      ],
    });
    await f.open('/approvals');

    const table = page.getByRole('table');
    await expect(table.getByText('Alice Ontario')).toBeVisible();
    await expect(page.getByText('Bob Vancouver')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
});