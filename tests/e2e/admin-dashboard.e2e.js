import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Admin Dashboard & Analytics (Batch 11).
 *
 * Fully mocked against the real build. Covers the role-gated KPI tiles on the
 * main Dashboard (/), the sold-jobs drilldown, and the role isolation that
 * keeps admin analytics out of non-admin roles.
 *
 * Assertions are pinned to real source behaviour:
 *  - Dashboard.jsx renders an "Executive Pulse" section (Lead Conversion, Avg
 *    Margin, Avg Cycle Time, Contractor Compliance) only for admin (and not
 *    scheduling). An "At a Glance" section (Revenue, Leads, Sold Quotes,
 *    Pending Approvals, Projected Revenue) renders for admin/sales_manager.
 *    Finance sees FinanceAtAGlance; a regular consultant sees the consultant
 *    tiles. Subcontractor/PM roles return early dedicated dashboards.
 *  - Sold jobs come from the ONE shared dataset (useKpiSoldQuotes →
 *    Quote.filter sold + dedupe + isSoldJob). Revenue = sum of subtotal; the
 *    Sold Quotes count and the drilldown list come from the same scoped array.
 *  - Pending Approvals = Quote.count({approval_status: 'pending_approval'}).
 *    Leads count, Lead Conversion and Projected Revenue come from server-side
 *    Lead/Quote aggregates (groupBy status, sum total) — the mock computes real
 *    rows from the in-memory db.
 *  - The Sold Quotes tile opens a right-side Sheet drilldown listing the sold
 *    jobs; the Pending Approvals tile opens its own drilldown.
 */

// Today, as a local YYYY-MM-DD. The dashboard's default range is MTD
// (startOfMonth → now), so fixtures must sit inside the CURRENT month. A
// hardcoded date looks green until the month rolls over, then silently falls
// outside the window and every sold-quote figure reads 0.
function localToday() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const TODAY = localToday(); // always inside the default MTD window

const adminUser = {
  id: 'cccccccccccccccccccccccc',
  email: 'admin@example.invalid',
  full_name: 'Fixture Admin',
  role: 'admin',
  passcode_verified: true,
  region: 'Ontario',
  first_sign_in_date: '2026-01-01',
};

const repUser = {
  ...adminUser,
  email: 'rep@example.invalid',
  full_name: 'Fixture Rep',
  role: 'user',
};

const financeUser = {
  ...adminUser,
  email: 'finance@example.invalid',
  full_name: 'Fixture Finance',
  role: 'finance',
};

// 3 active sold jobs + 1 archived sold job (must be excluded by is_active:$ne:false)
const soldQuotes = [
  { id: 's1', customer_name: 'Admin Cust One', quote_number: 'Q-1001', renovation_type: '3PC Bathroom', status: 'Sold', is_active: true, subtotal: 1000, total: 1130, sold_date: TODAY, sales_rep_email: 'rep@example.invalid' },
  { id: 's2', customer_name: 'Admin Cust Two', quote_number: 'Q-1002', renovation_type: 'Full Kitchen Renovation', status: 'Sold', is_active: true, subtotal: 2000, total: 2260, sold_date: TODAY, sales_rep_email: 'rep@example.invalid' },
  { id: 's3', customer_name: 'Admin Cust Three', quote_number: 'Q-1003', renovation_type: 'Basement', status: 'Sold', is_active: true, subtotal: 3000, total: 3390, sold_date: TODAY, sales_rep_email: 'rep@example.invalid' },
  { id: 's4', customer_name: 'Archived Excluded', quote_number: 'Q-1004', renovation_type: '3PC Bathroom', status: 'Sold', is_active: false, subtotal: 9999, total: 9999, sold_date: TODAY },
];

// 2 pending-approval quotes (also count as open pipeline: status 'Sent', active)
const pendingApprovalQuotes = [
  { id: 'p1', customer_name: 'Pending Alpha', quote_number: 'Q-2001', renovation_type: '3PC Bathroom', status: 'Sent', is_active: true, approval_status: 'pending_approval', total: 500, quote_date: TODAY },
  { id: 'p2', customer_name: 'Pending Beta', quote_number: 'Q-2002', renovation_type: 'Tiles', status: 'Sent', is_active: true, approval_status: 'pending_approval', total: 700, quote_date: TODAY },
];

// Leads: New 4, In Progress 1, Sold 3, Lost 2 → total 10, valid 10, conversion 30%.
// activeLeadsCount (status not in Lost/NoOp/Sold) = 5; newLeadsCount = 4.
const leads = [
  ...Array.from({ length: 4 }, (_, i) => ({ id: 'l-n' + i, status: 'New', region: 'Ontario', created_date: TODAY })),
  { id: 'l-ip1', status: 'In Progress', region: 'Ontario', created_date: TODAY },
  ...Array.from({ length: 3 }, (_, i) => ({ id: 'l-s' + i, status: 'Sold', region: 'Ontario', created_date: TODAY })),
  ...Array.from({ length: 2 }, (_, i) => ({ id: 'l-l' + i, status: 'Lost', region: 'Ontario', created_date: TODAY })),
];

const baseFixtures = { quotes: [...soldQuotes, ...pendingApprovalQuotes], leads };

// ---------------------------------------------------------------------------
// Admin role
// ---------------------------------------------------------------------------

test.describe('Admin dashboard analytics', () => {
  test('At a Glance KPIs reflect the mocked sold-quote dataset', async ({ page }) => {
    const f = await mockApp(page, { user: adminUser, ...baseFixtures });
    await f.open('/');

    // Revenue = 1000+2000+3000 = 6000 (formatCurrency strips the leading $).
    const glance = page.locator('section', { hasText: 'At a Glance' }).first();
    await expect(glance).toContainText('6,000');
    // Sold Quotes tile value = 3 (archived s4 excluded).
    await expect(glance).toContainText('Sold Quotes');
    await expect(glance.getByText('3', { exact: true })).toBeVisible();
    // Pending Approvals = 2 (Quote.count pending_approval).
    await expect(glance).toContainText('Pending Approvals');
    // Leads = activeLeadsCount = 5 (New 4 + In Progress 1).
    await expect(glance.getByText('5', { exact: true })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('Executive Pulse renders Lead Conversion, Avg Margin, Avg Cycle Time, Contractor Compliance', async ({ page }) => {
    const f = await mockApp(page, { user: adminUser, ...baseFixtures });
    await f.open('/');

    const pulse = page.locator('section', { hasText: 'Executive Pulse' }).first();
    await expect(pulse).toContainText('Lead Conversion');
    await expect(pulse).toContainText('Avg Margin');
    await expect(pulse).toContainText('Avg Cycle Time');
    await expect(pulse).toContainText('Contractor Compliance');
    // 3 sold / 10 valid = 30%.
    await expect(pulse.getByText('30%')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('Projected Revenue reflects the pending-pipeline aggregate', async ({ page }) => {
    const f = await mockApp(page, { user: adminUser, ...baseFixtures });
    await f.open('/');

    const glance = page.locator('section', { hasText: 'At a Glance' }).first();
    await expect(glance).toContainText('Projected Revenue');
    // pipeline value = 500+700 = 1200; closeRate = 3/(3+2) = 0.6 → 720.
    await expect(glance).toContainText('720');
    expect(f.errors).toEqual([]);
  });

  test('the Sold Quotes tile opens a drilldown listing the sold jobs', async ({ page }) => {
    const f = await mockApp(page, { user: adminUser, ...baseFixtures });
    await f.open('/');

    // The Sold Quotes StatCard is clickable (onClick → soldDrilldownOpen). Click
    // it inside the At a Glance section: "Sold Quotes" also appears in chart
    // legends elsewhere on the dashboard.
    const glanceSection = page.locator('section', { hasText: 'At a Glance' }).first();
    await glanceSection.getByText('Sold Quotes', { exact: true }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: /Sold Quotes/ })).toBeVisible();
    await expect(sheet.getByText('Admin Cust One')).toBeVisible();
    await expect(sheet.getByText('Admin Cust Two')).toBeVisible();
    await expect(sheet.getByText('Admin Cust Three')).toBeVisible();
    await expect(sheet.getByText('Archived Excluded')).not.toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('the Pending Approvals tile opens its own drilldown', async ({ page }) => {
    const f = await mockApp(page, { user: adminUser, ...baseFixtures });
    await f.open('/');

    await page.getByText('Pending Approvals').first().click();
    const sheet = page.locator('[role="dialog"], aside').filter({ hasText: 'Pending Approvals' }).last();
    await expect(sheet.getByText(/Pending Approvals \(2\)/)).toBeVisible();
    await expect(sheet.getByText('Pending Alpha')).toBeVisible();
    await expect(sheet.getByText('Pending Beta')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('Visual Insights section renders for admin', async ({ page }) => {
    const f = await mockApp(page, { user: adminUser, ...baseFixtures });
    await f.open('/');

    await expect(page.locator('section', { hasText: 'Visual Insights' })).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Role isolation
// ---------------------------------------------------------------------------

test.describe('Role isolation on the dashboard', () => {
  test('a regular consultant does not see admin KPI sections', async ({ page }) => {
    const f = await mockApp(page, { user: repUser, ...baseFixtures });
    await f.open('/');

    // Admin-only sections are gated out for role 'user'.
    await expect(page.locator('section', { hasText: 'Executive Pulse' })).toHaveCount(0);
    await expect(page.locator('section', { hasText: 'Projected Revenue' })).toHaveCount(0);
    // The consultant's own "At a Glance" section renders Sold Jobs.
    await expect(page.locator('section', { hasText: 'At a Glance' })).toContainText('Sold Jobs');
    expect(f.errors).toEqual([]);
  });

  test('a finance user sees Finance at a Glance, not the admin tiles', async ({ page }) => {
    const f = await mockApp(page, { user: financeUser, ...baseFixtures });
    await f.open('/');

    await expect(page.locator('section', { hasText: 'Sold Revenue' })).toBeVisible();
    await expect(page.locator('section', { hasText: 'Outstanding Payments' })).toBeVisible();
    // Admin-only tiles are absent.
    await expect(page.locator('section', { hasText: 'Projected Revenue' })).toHaveCount(0);
    await expect(page.locator('section', { hasText: 'Executive Pulse' })).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
});