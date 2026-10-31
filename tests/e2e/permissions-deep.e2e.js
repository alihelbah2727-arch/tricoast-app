import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Deep permissions & role-gated actions (Batch 6).
 *
 * Batch 1's role-access spec covered the two coarse layers — the Layout sidebar
 * whitelist (which routes each role may see) and the SalesDashboard tab gate.
 * This batch goes one layer deeper: the in-page **action** controls that are
 * conditionally rendered for the user's role, not merely the page's nav link.
 *
 * All assertions are against real `{isAdmin && ...}` / `{!isSalesManager && ...}`
 * guards in the page source. Fully mocked; no production record is read.
 *
 * Surfaces covered:
 *  - Leads (`/leads`): the per-row delete (Trash) button and the bulk-select
 *    column are `{isAdmin && ...}` in LeadsTable. A rep can still view/edit leads
 *    but cannot delete or bulk-delete.
 *  - Approvals (`/approvals`): on the Custom Line Items tab, the select-all
 *    header checkbox and the per-line delete button are admin-only; the
 *    Approve/Reject buttons render for any role on a Pending line (approval is
 *    enforced server-side, not hidden client-side). The Scope Reviews tab is
 *    hidden for sales_manager (`{!isSalesManager && ...}`).
 *
 * What is deliberately NOT covered:
 *  - Users page invite/delete — those buttons are NOT role-gated in the UI
 *    (Users.jsx renders them for everyone and relies on platform enforcement +
 *    the sidebar hiding the route). Asserting their visibility per role would
 *    just encode the current lack of a client guard, which isn't useful as a
 *    regression test.
 */

const admin = { role: 'admin' };
const rep = { id: 'u1', email: 'rep@example.invalid', full_name: 'Rep User', role: 'user', region: 'Ontario' };
const salesManager = { id: 'm1', email: 'sm@example.invalid', full_name: 'Mgr User', role: 'sales_manager', region: 'Ontario' };

// ---- Leads fixtures --------------------------------------------------------

const lead = (id, name, extra = {}) => ({
  id,
  customer_name: name,
  email: 'c@example.invalid',
  phone: '4165550100',
  address: '1 Front St',
  city: 'Toronto',
  region: 'Ontario',
  status: 'New',
  lead_type: 'Bathroom',
  renovation_type: '3PC Bathroom',
  source: 'Walk-in',
  created_date: '2026-10-23T01:00:00Z',
  ...extra,
});

const leadFixtures = (user, leads) => ({
  user,
  leads,
  quotes: [],
  quoteReports: [],
  stores: [],
});

// ---- Approvals fixtures ----------------------------------------------------

const approvQuote = (id, name = 'Acme Reno') => ({
  id,
  customer_name: name,
  customer_email: 'c@example.invalid',
  sales_rep_name: 'Rep User',
  sales_rep_email: 'rep@example.invalid',
  quote_number: 'TC-9001',
  status: 'Sent',
  region: 'Ontario',
  renovation_type: '3PC Bathroom',
  is_active: true,
  created_date: '2026-10-23T01:00:00Z',
  updated_date: '2026-10-23T01:00:00Z',
});

const customLine = (id, quoteId, extra = {}) => ({
  id,
  quote_id: quoteId,
  line_item_name: 'Custom vanity upgrade',
  description: 'Hand-built oak vanity',
  unit_price: 1200,
  is_custom: true,
  is_optional: false,
  approval_status: 'Pending',
  approved_by: '',
  approved_at: null,
  assigned_scopes: [],
  created_date: '2026-10-23T01:00:00Z',
  ...extra,
});

const approvalFixtures = (user) => ({
  user,
  serviceLineItems: [customLine('s1', 'q1')],
  quotes: [approvQuote('q1')],
});

// ===========================================================================
// Leads — delete & bulk-select are admin-only
// ===========================================================================

test.describe('Leads — delete & bulk-select action gating', () => {
  test('admin sees the per-row delete button and the bulk-select column', async ({ page }) => {
    const f = await mockApp(page, leadFixtures(admin, [lead('L1', 'Acme Reno')]));
    await f.open('/leads');

    // The lead's customer name appears in more than one place on the page
    // (row card + table cell), so scope the assertion to the table.
    await expect(page.getByRole('table').getByText('Acme Reno').first()).toBeVisible();
    // LeadsTable renders the Trash button only inside `{isAdmin && ...}`, in both
    // the desktop table and the mobile card list. The mobile copy comes first in
    // the DOM and is display-hidden at desktop width, so scope to the table.
    const leadTable = page.getByRole('table');
    await expect(leadTable.locator('button.text-destructive').first()).toBeVisible();
    expect(await leadTable.locator('button.text-destructive').count()).toBeGreaterThan(0);
    // The select-all checkbox lives in the desktop table thead (`canBulkDelete`).
    expect(await page.locator('thead button[role="checkbox"]').count()).toBe(1);
    expect(f.errors).toEqual([]);
  });

  test('rep sees no delete button and no bulk-select column', async ({ page }) => {
    const f = await mockApp(
      page,
      leadFixtures(rep, [lead('L1', 'Acme Reno', { assigned_to_email: rep.email, assigned_to_name: rep.full_name })]),
    );
    await f.open('/leads');

    // The lead's customer name appears in more than one place on the page
    // (row card + table cell), so scope the assertion to the table.
    await expect(page.getByRole('table').getByText('Acme Reno').first()).toBeVisible();
    // No destructive delete controls and no select-all header checkbox.
    expect(await page.locator('button.text-destructive').count()).toBe(0);
    expect(await page.locator('thead button[role="checkbox"]').count()).toBe(0);
    expect(f.errors).toEqual([]);
  });
});

// ===========================================================================
// Approvals — bulk-select + per-line delete are admin-only; Scope Reviews tab
// ===========================================================================

test.describe('Approvals — role-gated line-item actions & tabs', () => {
  test('admin sees the select-all header and per-line delete on Custom Line Items', async ({ page }) => {
    const f = await mockApp(page, approvalFixtures(admin));
    await f.open('/approvals');

    await page.getByRole('tab', { name: /Custom Line Items/ }).click();
    // The line name is rendered in both the summary list and the table, so
    // scope the assertion to the table.
    await expect(page.getByRole('table').getByText('Custom vanity upgrade').first()).toBeVisible();

    // Admin-only select-all checkbox in the table header.
    expect(await page.locator('thead button[role="checkbox"]').count()).toBe(1);
    // Admin-only per-line delete (Trash) button.
    await expect(page.locator('button.text-destructive').first()).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('rep sees Approve/Reject on a Pending line but no delete or bulk-select', async ({ page }) => {
    const f = await mockApp(page, approvalFixtures(rep));
    await f.open('/approvals');

    await page.getByRole('tab', { name: /Custom Line Items/ }).click();
    // The line name is rendered in both the summary list and the table, so
    // scope the assertion to the table.
    await expect(page.getByRole('table').getByText('Custom vanity upgrade').first()).toBeVisible();

    // Approve/Reject render for any role on a Pending line (enforced server-side).
    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reject', exact: true })).toBeVisible();
    // But the admin-only delete + bulk-select are absent.
    expect(await page.locator('button.text-destructive').count()).toBe(0);
    expect(await page.locator('thead button[role="checkbox"]').count()).toBe(0);
    expect(f.errors).toEqual([]);
  });

  test('sales_manager has no Scope Reviews tab; admin does', async ({ page }) => {
    const f = await mockApp(page, approvalFixtures(salesManager));
    await f.open('/approvals');
    // The Scope Reviews tab is wrapped in `{!isSalesManager && ...}`.
    await expect(page.getByRole('tab', { name: /Scope Reviews/ })).toHaveCount(0);
    // Custom Line Items is still available to a sales manager.
    await expect(page.getByRole('tab', { name: /Custom Line Items/ })).toBeVisible();
    expect(f.errors).toEqual([]);

    // Contrast: admin sees the Scope Reviews tab.
    const f2 = await mockApp(page, approvalFixtures(admin));
    await f2.open('/approvals');
    await expect(f2.page.getByRole('tab', { name: /Scope Reviews/ })).toBeVisible();
    expect(f2.errors).toEqual([]);
  });
});