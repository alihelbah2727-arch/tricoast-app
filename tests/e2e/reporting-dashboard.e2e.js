import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Reporting Dashboard — who may open it, the tab shell, and each tab's panels.
 *
 * Grounded in src/lib/reportingScope.js + src/pages/Reporting.jsx:
 *  - resolveReportingAccess: admin and finance see everything; a sales_manager
 *    is limited to `user.managed_regions` and, with none assigned, gets the
 *    "No managed regions assigned" screen; every other role gets
 *    "Admin Access Required".
 *  - Eight tabs: Overview, Sales, Finance, Commissions, Leads, Waste Mgmt,
 *    Scheduling, Purchasing. Overview renders ReportsOverview (Revenue (Sold),
 *    Avg Ticket, Open Pipeline, Lead Conversion + the Sales / Leads / Finance /
 *    Operations & Scheduling cards).
 *  - Sales renders Total Revenue (Sold), Total Profit, Commission Paid,
 *    Commission (3rd Pmt Verified), the 6-month margin trend and Quotes by Status.
 *  - Each remaining tab renders its own panel with its own headings.
 */

const adminUser = { id: 'rp-admin', email: 'admin@example.invalid', full_name: 'Report Admin', role: 'admin', passcode_verified: true, region: 'Ontario', first_sign_in_date: '2026-01-01' };
const financeUser = { ...adminUser, id: 'rp-fin', email: 'fin@example.invalid', full_name: 'Report Finance', role: 'finance' };
const managerWithRegions = { ...adminUser, id: 'rp-mgr', email: 'mgr@example.invalid', full_name: 'Region Manager', role: 'sales_manager', managed_regions: ['Ontario'] };
const managerNoRegions = { ...adminUser, id: 'rp-mgr0', email: 'mgr0@example.invalid', full_name: 'No Region Manager', role: 'sales_manager', managed_regions: [] };
const repUser = { ...adminUser, id: 'rp-rep', email: 'rep@example.invalid', full_name: 'Report Rep', role: 'user' };

const TODAY = (() => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
})();

const quotes = [
  { id: 'rq1', quote_number: 'R-1001', customer_name: 'Reporting Customer', renovation_type: '3PC Bathroom', status: 'Sold', is_active: true, is_deleted: false, subtotal: 1000, total: 1130, sold_date: TODAY, quote_date: TODAY, region: 'Ontario', sales_rep_name: 'Jordan Rep', sales_rep_email: 'rep@example.invalid', store_number: '7001' },
  { id: 'rq2', quote_number: 'R-1002', customer_name: 'Pipeline Customer', renovation_type: '3PC Bathroom', status: 'Sent', is_active: true, is_deleted: false, subtotal: 800, total: 904, quote_date: TODAY, region: 'Ontario', sales_rep_name: 'Jordan Rep', sales_rep_email: 'rep@example.invalid' },
];

async function openReporting(page, overrides = {}) {
  const app = await mockApp(page, {
    user: adminUser,
    quotes,
    leads: [],
    stores: [],
    db: { QuoteReport: [], MaterialOrder: [], Installer: [], User: [] },
    ...overrides,
  });
  await app.open('/reporting');
  return app;
}

test.describe('Reporting — access control', () => {
  test('an admin opens the dashboard', async ({ page }) => {
    await openReporting(page);
    await expect(page.getByRole('heading', { name: 'Reporting Dashboard' })).toBeVisible();
  });

  test('finance is authorized too', async ({ page }) => {
    await openReporting(page, { user: financeUser });
    await expect(page.getByRole('heading', { name: 'Reporting Dashboard' })).toBeVisible();
  });

  test('a sales manager with managed regions is limited to them', async ({ page }) => {
    await openReporting(page, { user: managerWithRegions });
    await expect(page.getByText('Limited to your managed regions: Ontario')).toBeVisible();
  });

  test('a sales manager with no managed regions is told so', async ({ page }) => {
    await openReporting(page, { user: managerNoRegions });
    await expect(page.getByRole('heading', { name: 'No managed regions assigned' })).toBeVisible();
  });

  test('a consultant is refused with the admin-only notice', async ({ page }) => {
    await openReporting(page, { user: repUser });
    await expect(page.getByRole('heading', { name: 'Admin Access Required' })).toBeVisible();
  });

  test('a refused role never reads the reporting collections', async ({ page }) => {
    const app = await openReporting(page, { user: repUser });
    expect(app.reads.some((r) => r.entity === 'Quote')).toBeFalsy();
  });
});

test.describe('Reporting — shell and filters', () => {
  test('renders all eight tabs', async ({ page }) => {
    await openReporting(page);
    for (const label of ['Overview', 'Sales', 'Finance', 'Commissions', 'Leads', 'Waste Mgmt', 'Scheduling', 'Purchasing']) {
      await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
    }
  });

  test('the overview leads with the four headline KPIs', async ({ page }) => {
    await openReporting(page);
    for (const label of ['Revenue (Sold)', 'Avg Ticket', 'Open Pipeline', 'Lead Conversion']) {
      await expect(page.getByText(label, { exact: true })).toBeVisible();
    }
  });

  test('the overview summarises Sales, Leads, Finance and Operations', async ({ page }) => {
    await openReporting(page);
    for (const title of ['Sales', 'Leads', 'Finance']) {
      await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
    }
    await expect(page.getByText('Operations & Scheduling', { exact: true })).toBeVisible();
  });

  test('the region selector offers all regions to an admin', async ({ page }) => {
    await openReporting(page);
    await page.getByRole('combobox').first().click();
    await expect(page.getByRole('option', { name: 'All Regions' })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Ontario' })).toBeVisible();
  });

  test('a restricted manager only sees their own region in the selector', async ({ page }) => {
    await openReporting(page, { user: managerWithRegions });
    await page.getByRole('combobox').first().click();
    await expect(page.getByRole('option', { name: 'Ontario' })).toBeVisible();
    await expect(page.getByRole('option', { name: 'British Columbia' })).toHaveCount(0);
  });

  test('the consultant filter is present', async ({ page }) => {
    await openReporting(page);
    await expect(page.getByPlaceholder('All consultants')).toBeVisible();
  });

  test('the renovation-type filter is present', async ({ page }) => {
    await openReporting(page);
    await expect(page.getByPlaceholder('All renovation types')).toBeVisible();
  });

  test('the lead-type filter is present', async ({ page }) => {
    await openReporting(page);
    await expect(page.getByPlaceholder('All lead types')).toBeVisible();
  });

  test('the project summary export opens a picker that requires a quote', async ({ page }) => {
    await openReporting(page);
    await page.getByRole('button', { name: 'Project Summary Export' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Export Excel' })).toBeDisabled();
    await dialog.getByRole('combobox').click();
    await page.getByRole('option', { name: /R-1001/ }).click();
    await expect(dialog.getByRole('button', { name: 'Export Excel' })).toBeEnabled();
  });

  test('switching back to Overview restores the summary cards', async ({ page }) => {
    await openReporting(page);
    await page.getByRole('button', { name: 'Sales', exact: true }).click();
    await page.getByRole('button', { name: 'Overview', exact: true }).click();
    await expect(page.getByText('Avg Ticket', { exact: true })).toBeVisible();
  });
});

test.describe('Reporting — tab content', () => {
  test('Sales shows the four revenue and commission KPIs', async ({ page }) => {
    await openReporting(page);
    await page.getByRole('button', { name: 'Sales', exact: true }).click();
    for (const title of ['Total Revenue (Sold)', 'Total Profit', 'Commission Paid', 'Commission (3rd Pmt Verified)']) {
      await expect(page.getByText(title, { exact: true })).toBeVisible();
    }
  });

  test('Sales shows the margin trend and the status mix', async ({ page }) => {
    await openReporting(page);
    await page.getByRole('button', { name: 'Sales', exact: true }).click();
    await expect(page.getByText('Profit Margin Trend (6 Months)')).toBeVisible();
    await expect(page.getByText('Quotes by Status')).toBeVisible();
  });

  test('Finance shows the renovation-type cost comparison', async ({ page }) => {
    await openReporting(page);
    await page.getByRole('button', { name: 'Finance', exact: true }).click();
    await expect(page.getByText('Revenue vs. Costs by Renovation Type (Sold)')).toBeVisible();
  });

  test('Commissions names the year it summarises', async ({ page }) => {
    await openReporting(page);
    await page.getByRole('button', { name: 'Commissions', exact: true }).click();
    await expect(page.getByText(new RegExp(`Commission Summary — ${new Date().getFullYear()}`))).toBeVisible();
  });

  test('Leads reports the HD vs organic ratio', async ({ page }) => {
    await openReporting(page);
    await page.getByRole('button', { name: 'Leads', exact: true }).click();
    await expect(page.getByText('Lead Ratio: HD vs Organic')).toBeVisible();
    await expect(page.getByText('Closing Ratio: HD vs Organic')).toBeVisible();
  });

  test('Waste Mgmt reports the monthly disposal spend', async ({ page }) => {
    await openReporting(page);
    await page.getByRole('button', { name: 'Waste Mgmt', exact: true }).click();
    await expect(page.getByText('Monthly Disposal Fee Spend')).toBeVisible();
    await expect(page.getByText('Per-Job Disposal Fees')).toBeVisible();
  });

  test('Scheduling reports activity by person', async ({ page }) => {
    await openReporting(page);
    await page.getByRole('button', { name: 'Scheduling', exact: true }).click();
    await expect(page.getByText('Scheduling Activity by Person')).toBeVisible();
  });

  test('Purchasing reports activity and PO volume', async ({ page }) => {
    await openReporting(page);
    await page.getByRole('button', { name: 'Purchasing', exact: true }).click();
    await expect(page.getByText('Purchasing Activity by Person')).toBeVisible();
    await expect(page.getByText('POs by Status')).toBeVisible();
    await expect(page.getByText('Monthly PO Volume')).toBeVisible();
  });

  test('only one tab renders at a time', async ({ page }) => {
    await openReporting(page);
    await page.getByRole('button', { name: 'Waste Mgmt', exact: true }).click();
    await expect(page.getByText('Monthly Disposal Fee Spend')).toBeVisible();
    await expect(page.getByText('Profit Margin Trend (6 Months)')).toHaveCount(0);
  });
});