import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';
import { makeUser, resetIds } from './lib/fixtures.mjs';

/**
 * Approvals — the queue summary, the pending-work KPIs and the role-gated tabs.
 *
 * Grounded in src/pages/Approvals.jsx and its tab components:
 *  - The header prints "<n> custom line items · <n> quotes · <n> scope reviews ·
 *    <n> reactivation requests · <n> POs · <n> catalog suggestions pending".
 *  - ApprovalsMetrics derives Pending / Approved value as unit_price * quantity,
 *    counts Approved rows, computes a 30-day rejection rate, and lists pending
 *    items per sales rep (from the quote's sales_rep_name).
 *  - Tab gating: Scope Reviews is hidden for a sales_manager; Reactivation
 *    Requests is shown only to admin / sales_manager; Catalog Suggestions only to
 *    an admin.
 *  - reactivation-requests calls decideQuoteReactivation({request_id, decision})
 *    with decision 'approved' | 'closed', then notifyApprovalDecision for the
 *    requester.
 */

const ADMIN = makeUser({ role: 'admin', full_name: 'Admin User', email: 'admin@example.invalid', id: 'adm1' });
const MANAGER = makeUser({ role: 'sales_manager', full_name: 'Casey Manager', email: 'manager@example.invalid', id: 'mgr1' });
const REP = makeUser({ role: 'user', full_name: 'Jordan Rep', email: 'rep@example.invalid', id: 'rep1' });

const quote = (o = {}) => ({
  id: 'apq1', quote_number: 'AP-500', customer_name: 'Approval Customer', region: 'Ontario',
  renovation_type: '3PC Bathroom', status: 'Sent', sales_rep_name: 'Jordan Rep',
  sales_rep_email: 'rep@example.invalid', total: 4000, subtotal: 3500, approval_status: 'pending_approval',
  ...o,
});

const line = (o = {}) => ({
  id: 'apl1', quote_id: 'apq1', line_item_name: 'Custom vanity', quantity: 1, unit_price: 500,
  is_custom: true, approval_status: 'Pending', created_date: '2026-11-05T12:00:00Z',
  updated_date: '2026-11-05T12:00:00Z',
  ...o,
});

const lines = () => [
  line({ id: 'apl1', line_item_name: 'Custom vanity', quantity: 2, unit_price: 500 }),
  line({ id: 'apl2', line_item_name: 'Custom shelf', quantity: 1, unit_price: 250 }),
  line({ id: 'apl3', line_item_name: 'Agreed niche', quantity: 1, unit_price: 400, approved_unit_price: 450, approval_status: 'Approved' }),
  line({ id: 'apl4', line_item_name: 'Declined bench', quantity: 1, unit_price: 100, approval_status: 'Rejected' }),
];

const requests = () => [
  {
    id: 'apr1', quote_id: 'apq1', quote_number: 'AP-500', customer_name: 'Approval Customer',
    requested_by_name: 'Consultant Carla', requested_by_email: 'carla@example.invalid',
    sales_rep_name: 'Jordan Rep', status: 'Pending', quote_total: 4200, lifecycle_state: 'archived',
    created_date: '2026-11-06T14:00:00Z', reason: 'Customer came back ready to sign',
  },
  {
    id: 'apr2', quote_id: 'apq2', quote_number: 'AP-501', customer_name: 'Second Customer',
    requested_by_name: 'Consultant Dan', requested_by_email: 'dan@example.invalid',
    status: 'Approved', quote_total: 1500, decided_by_name: 'Admin User',
    created_date: '2026-11-01T09:00:00Z', decided_at: '2026-11-02T09:00:00Z',
  },
];

async function openApprovals(page, user, overrides = {}) {
  const app = await mockApp(page, {
    user,
    quotes: [quote(), quote({ id: 'apq2', quote_number: 'AP-501', customer_name: 'Second Customer', status: 'Sold', approval_status: 'not_required' })],
    serviceLineItems: lines(),
    db: {
      QuoteReactivationRequest: requests(),
      MaterialOrder: [{ id: 'appo1', quote_id: 'apq1', quote_number: 'AP-500', customer_name: 'Approval Customer', approval_status: 'pending_approval', approval_requested_at: '2026-11-06T12:00:00Z', status: 'pending' }],
    },
    ...overrides,
  });
  await app.open('/approvals');
  await expect(page.getByRole('heading', { name: 'Approvals' })).toBeVisible();
  return app;
}

test.beforeEach(() => resetIds());

test.describe('Approvals — summary and KPIs', () => {
  test('summarises every pending queue in the header', async ({ page }) => {
    await openApprovals(page, ADMIN);
    const summary = page.getByText(/custom line items/).first();
    await expect(summary).toContainText('2 custom line items');
    await expect(summary).toContainText('1 quotes');
    await expect(summary).toContainText('1 reactivation requests');
    await expect(summary).toContainText('1 POs');
  });

  test('counts the pending custom lines', async ({ page }) => {
    await openApprovals(page, ADMIN);
    await expect(page.getByText('Pending Approvals').first()).toBeVisible();
    await expect(page.getByText('1,250.00 total value')).toBeVisible();
  });

  test('values the approved lines at their approved price', async ({ page }) => {
    await openApprovals(page, ADMIN);
    await expect(page.getByText('Approved (30d)')).toBeVisible();
    await expect(page.getByText('450.00 approved')).toBeVisible();
  });

  test('reports the 30-day rejection rate', async ({ page }) => {
    await openApprovals(page, ADMIN);
    await expect(page.getByText('Rejection Rate')).toBeVisible();
    await expect(page.getByText('25%')).toBeVisible();
  });

  test('lists pending work per sales rep', async ({ page }) => {
    await openApprovals(page, ADMIN);
    await expect(page.getByText('Pending by Sales Rep')).toBeVisible();
    await expect(page.getByText('Jordan Rep').first()).toBeVisible();
    await expect(page.getByText('2 pending')).toBeVisible();
  });

  test('shows the all-clear when nothing is pending', async ({ page }) => {
    await openApprovals(page, ADMIN, { serviceLineItems: [line({ id: 'apl3', approval_status: 'Approved' })] });
    await expect(page.getByText('No pending approvals')).toBeVisible();
  });
});

test.describe('Approvals — tab visibility by role', () => {
  test('an admin sees all six queues', async ({ page }) => {
    await openApprovals(page, ADMIN);
    for (const name of [/Quote Approvals/, /Custom Line Items/, /Scope Reviews/, /Reactivation Requests/, /PO Approvals/, /Catalog Suggestions/]) {
      await expect(page.getByRole('tab', { name })).toBeVisible();
    }
  });

  test('a sales manager loses Scope Reviews and Catalog Suggestions', async ({ page }) => {
    await openApprovals(page, MANAGER);
    await expect(page.getByRole('tab', { name: /Scope Reviews/ })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: /Catalog Suggestions/ })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: /Reactivation Requests/ })).toBeVisible();
  });

  test('a consultant keeps Scope Reviews but not the admin queues', async ({ page }) => {
    await openApprovals(page, REP);
    await expect(page.getByRole('tab', { name: /Scope Reviews/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Reactivation Requests/ })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: /Catalog Suggestions/ })).toHaveCount(0);
  });

  test('every role reaches the PO queue', async ({ page }) => {
    await openApprovals(page, REP);
    await expect(page.getByRole('tab', { name: /PO Approvals/ })).toBeVisible();
  });
});

test.describe('Approvals — custom line items', () => {
  test('lists a pending custom line', async ({ page }) => {
    await openApprovals(page, ADMIN);
    await page.getByRole('tab', { name: /Custom Line Items/ }).click();
    await expect(page.getByText('Custom vanity').first()).toBeVisible();
  });

  test('shows the empty state when no custom lines exist', async ({ page }) => {
    await openApprovals(page, ADMIN, { serviceLineItems: [] });
    await page.getByRole('tab', { name: /Custom Line Items/ }).click();
    await expect(page.getByText('No custom lines found')).toBeVisible();
  });
});

test.describe('Approvals — reactivation requests', () => {
  const openRequests = async (page, user = ADMIN) => {
    await openApprovals(page, user);
    await page.getByRole('tab', { name: /Reactivation Requests/ }).click();
    await expect(page.getByText('Approval Customer').first()).toBeVisible();
  };

  test('lists a pending request with its quote and customer', async ({ page }) => {
    await openRequests(page);
    await expect(page.getByText('AP-500').first()).toBeVisible();
    await expect(page.getByText('Pending').first()).toBeVisible();
  });

  test('shows who asked and why', async ({ page }) => {
    await openRequests(page);
    await expect(page.getByText(/Requested by Consultant Carla/)).toBeVisible();
    await expect(page.getByText(/Customer came back ready to sign/)).toBeVisible();
  });

  test('shows the quote total on the request', async ({ page }) => {
    await openRequests(page);
    await expect(page.getByText('4,200.00')).toBeVisible();
  });

  test('approving invokes the decision function', async ({ page }) => {
    const app = await openApprovals(page, ADMIN);
    await page.getByRole('tab', { name: /Reactivation Requests/ }).click();
    await page.getByRole('button', { name: /Approve & reactivate/ }).first().click();
    const call = await app.waitForWrite((w) => w.fn === 'decideQuoteReactivation');
    expect(call.body).toEqual({ request_id: 'apr1', decision: 'approved' });
  });

  test('declining invokes the decision function as closed', async ({ page }) => {
    const app = await openApprovals(page, ADMIN);
    await page.getByRole('tab', { name: /Reactivation Requests/ }).click();
    await page.getByRole('button', { name: 'Decline' }).first().click();
    const call = await app.waitForWrite((w) => w.fn === 'decideQuoteReactivation');
    expect(call.body).toEqual({ request_id: 'apr1', decision: 'closed' });
  });

  test('the requester is notified of the decision', async ({ page }) => {
    const app = await openApprovals(page, ADMIN);
    await page.getByRole('tab', { name: /Reactivation Requests/ }).click();
    await page.getByRole('button', { name: /Approve & reactivate/ }).first().click();
    const call = await app.waitForWrite((w) => w.fn === 'notifyApprovalDecision');
    expect(call.body.requester_email).toBe('carla@example.invalid');
    expect(call.body.decision).toBe('approved');
    expect(call.body.item_type).toBe('Quote Reactivation');
  });

  test('a decided request has no decision buttons', async ({ page }) => {
    await openApprovals(page, ADMIN);
    await page.getByRole('tab', { name: /Reactivation Requests/ }).click();
    // Only the one Pending request keeps its decision buttons.
    await expect(page.getByRole('button', { name: /Approve & reactivate/ })).toHaveCount(1);
    await expect(page.getByText(/Reactivated by Admin User/)).toBeVisible();
  });

  test('search narrows the request list', async ({ page }) => {
    await openApprovals(page, ADMIN);
    await page.getByRole('tab', { name: /Reactivation Requests/ }).click();
    await page.getByPlaceholder(/Search by customer, sales rep, quote #/).fill('Second');
    await expect(page.getByText('Second Customer').first()).toBeVisible();
    await expect(page.getByText('AP-500')).toHaveCount(0);
  });

  test('the Approved filter hides pending requests', async ({ page }) => {
    await openApprovals(page, ADMIN);
    await page.getByRole('tab', { name: /Reactivation Requests/ }).click();
    await page.getByRole('button', { name: 'Approved', exact: true }).click();
    await expect(page.getByText('Second Customer').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Approve & reactivate/ })).toHaveCount(0);
  });

  test('shows the empty state with no requests', async ({ page }) => {
    await openApprovals(page, ADMIN, { db: { QuoteReactivationRequest: [], MaterialOrder: [] } });
    await page.getByRole('tab', { name: /Reactivation Requests/ }).click();
    await expect(page.getByText('No reactivation requests found')).toBeVisible();
  });
});