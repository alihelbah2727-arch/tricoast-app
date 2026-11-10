import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Finance Hub — tabs, role gating, contract list maths and the compliance banner.
 *
 * Every number asserted here is derived from real source:
 *  - FinanceHub.jsx renders seven tabs and filters them for `contract_admin`
 *    down to CONTRACT_ADMIN_ALLOWED_TABS (overview, contracts, payments,
 *    subcontractors). A tab id the role may not see falls back to Overview.
 *  - Tab badges: Contracts = Quote.count(UNSIGNED_SOLD_QUERY); Subcontractors =
 *    Installer.count({is_restricted:true}) + VendorCredential.count({status:
 *    'Expired'}); Payments = Quote.count(overdueSoldQuery()).
 *  - ContractsTab counts come from useKpiSoldQuotes (status in Sold/Sold Paid in
 *    Full, active, not deleted) split by computeArchivedSet: "Sold Paid in Full"
 *    is an archive, an add-on inherits its parent's archive state. Filters are
 *    All / Unsigned / Signed / Add-On / Archived, applied client-side.
 *  - ContractRow prints formatCurrency(quote.total) with the "$" stripped
 *    (en-CA), and "✓ Signed" / "○ Unsigned".
 *  - FinancePulseMetrics: Sold Revenue = sum(subtotal || total) of sold jobs in
 *    the range, Overdue/At Risk = sold jobs whose QUOTE date is older than 60
 *    days, Unsigned Contracts = the server count above.
 *
 * Dates are relative to today because the pulse bar defaults to MTD; a frozen
 * literal would silently fall out of the window next month.
 */

function localToday() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const TODAY = localToday();

const adminUser = { id: 'fin-admin', email: 'admin@example.invalid', full_name: 'Fin Admin', role: 'admin', passcode_verified: true, region: 'Ontario', first_sign_in_date: '2026-01-01' };
const contractAdminUser = { ...adminUser, id: 'fin-ca', email: 'ca@example.invalid', full_name: 'Contract Admin', role: 'contract_admin' };
const financeUser = { ...adminUser, id: 'fin-fin', email: 'fin@example.invalid', full_name: 'Finance User', role: 'finance' };

/**
 * Five sold jobs:
 *   q1 unsigned active · q2 signed active · q3 add-on (active, non-AFS so it
 *   stays its own row) · q4 Sold Paid in Full (archived) · q5 sold in 2020
 *   (overdue, outside the MTD revenue window).
 * Active contract list = q1, q2, q3, q5 → All 4 · Unsigned 3 · Signed 1 ·
 * Add-On 1 · Archived 1. MTD revenue = 1000+2000+500+4000 = 7500 over 4 jobs.
 */
const baseQuotes = [
  { id: 'f-parent', customer_name: 'Unsigned Parent Co', quote_number: 'F-1001', renovation_type: '3PC Bathroom', status: 'Sold', is_active: true, is_deleted: false, subtotal: 1000, total: 1130, sold_date: TODAY, quote_date: TODAY, sales_rep_name: 'Jordan Rep', region: 'Ontario' },
  { id: 'f-signed', customer_name: 'Signed Customer Co', quote_number: 'F-1002', renovation_type: 'Full Kitchen Renovation', status: 'Sold', is_active: true, is_deleted: false, customer_signature: 'signed', subtotal: 2000, total: 2260, sold_date: TODAY, quote_date: TODAY, sales_rep_name: 'Casey Manager', region: 'Ontario' },
  { id: 'f-addon', customer_name: 'Add On Customer Co', quote_number: 'F-1003', renovation_type: '3PC Bathroom', parent_quote_id: 'f-parent', status: 'Sold', is_active: true, is_deleted: false, subtotal: 500, total: 565, sold_date: TODAY, quote_date: TODAY, sales_rep_name: 'Jordan Rep', region: 'Ontario' },
  { id: 'f-pif', customer_name: 'Paid In Full Co', quote_number: 'F-1004', renovation_type: '3PC Bathroom', status: 'Sold Paid in Full', is_active: true, is_deleted: false, signed_contract_url: 'https://example.invalid/c.pdf', subtotal: 4000, total: 4520, sold_date: TODAY, quote_date: TODAY, sales_rep_name: 'Jordan Rep', region: 'Ontario' },
  { id: 'f-old', customer_name: 'Overdue Old Co', quote_number: 'F-1005', renovation_type: '3PC Bathroom', status: 'Sold', is_active: true, is_deleted: false, subtotal: 100, total: 113, sold_date: '2020-01-15', quote_date: '2020-01-10', sales_rep_name: 'Jordan Rep', region: 'Ontario' },
];

async function openFinance(page, overrides = {}) {
  const app = await mockApp(page, {
    user: adminUser,
    quotes: baseQuotes,
    db: { Installer: [], VendorCredential: [], CommissionDeduction: [] },
    ...overrides,
  });
  await app.open('/finance');
  await expect(page.getByRole('heading', { name: 'Finance Hub' })).toBeVisible();
  return app;
}

const tab = (page, name) => page.getByRole('button', { name: new RegExp('^' + name) });

test.describe('Finance Hub — tabs and role gating', () => {
  test('an admin sees every finance tab', async ({ page }) => {
    await openFinance(page);
    for (const name of ['Overview', 'Job Search', 'Contracts', 'Payments', 'Subcontractors', 'Reports', 'Payroll']) {
      await expect(tab(page, name)).toBeVisible();
    }
  });

  test('a contract admin is limited to overview, contracts, payments and subcontractors', async ({ page }) => {
    await openFinance(page, { user: contractAdminUser });
    await expect(tab(page, 'Overview')).toBeVisible();
    await expect(tab(page, 'Contracts')).toBeVisible();
    await expect(tab(page, 'Payments')).toBeVisible();
    await expect(tab(page, 'Subcontractors')).toBeVisible();
    await expect(tab(page, 'Reports')).toHaveCount(0);
    await expect(tab(page, 'Payroll')).toHaveCount(0);
    await expect(tab(page, 'Job Search')).toHaveCount(0);
  });

  test('a finance user sees the unrestricted tab set', async ({ page }) => {
    await openFinance(page, { user: financeUser });
    await expect(tab(page, 'Reports')).toBeVisible();
    await expect(tab(page, 'Payroll')).toBeVisible();
  });

  test('a remembered tab this role cannot see falls back to the overview', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('finance-hub-tab', JSON.stringify('reports')));
    await openFinance(page, { user: contractAdminUser });
    await expect(page.getByText('Quick Access', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Reports & Analytics' })).toHaveCount(0);
  });

  test('the open tab survives a reload', async ({ page }) => {
    await openFinance(page);
    await tab(page, 'Contracts').click();
    await expect(page.getByRole('heading', { name: 'Contract Management' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Contract Management' })).toBeVisible();
  });

  test('the subcontractors tab badge shows the compliance issue count', async ({ page }) => {
    await openFinance(page, {
      db: {
        Installer: [{ id: 'i1', name: 'Restricted One', is_restricted: true }],
        VendorCredential: [{ id: 'v1', status: 'Expired' }, { id: 'v2', status: 'Expired' }],
        CommissionDeduction: [],
      },
    });
    await expect(tab(page, 'Subcontractors')).toContainText('3');
  });

  test('the payments tab badge shows the overdue sold-job count', async ({ page }) => {
    await openFinance(page);
    // Only f-old has a quote date older than 31 days.
    await expect(tab(page, 'Payments')).toContainText('1');
  });
});

test.describe('Finance Hub — contract list', () => {
  const openContracts = async (page, overrides) => {
    await openFinance(page, overrides);
    await tab(page, 'Contracts').click();
    await expect(page.getByRole('heading', { name: 'Contract Management' })).toBeVisible();
  };

  test('the filter chips count each contract group from the sold-quote dataset', async ({ page }) => {
    await openContracts(page);
    await expect(page.getByRole('button', { name: 'All (4)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Unsigned (3)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Signed (1)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add-On (1)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Archived (1)' })).toBeVisible();
  });

  test('an unsigned contract is labelled ○ Unsigned and a signed one ✓ Signed', async ({ page }) => {
    await openContracts(page);
    const unsignedRow = page.getByText('Unsigned Parent Co').locator('xpath=ancestor::div[contains(@class,"flex")][1]/..');
    await expect(unsignedRow).toContainText('○ Unsigned');
    const signedRow = page.getByText('Signed Customer Co').locator('xpath=ancestor::div[contains(@class,"flex")][1]/..');
    await expect(signedRow).toContainText('✓ Signed');
  });

  test('the Unsigned filter leaves only unsigned contracts', async ({ page }) => {
    await openContracts(page);
    await page.getByRole('button', { name: 'Unsigned (3)' }).click();
    await expect(page.getByText('Unsigned Parent Co')).toBeVisible();
    await expect(page.getByText('Add On Customer Co')).toBeVisible();
    await expect(page.getByText('Signed Customer Co')).toHaveCount(0);
  });

  test('the Signed filter leaves only signed contracts', async ({ page }) => {
    await openContracts(page);
    await page.getByRole('button', { name: 'Signed (1)' }).click();
    await expect(page.getByText('Signed Customer Co')).toBeVisible();
    await expect(page.getByText('Unsigned Parent Co')).toHaveCount(0);
  });

  test('the Add-On filter carries the Add-On chip', async ({ page }) => {
    await openContracts(page);
    await page.getByRole('button', { name: 'Add-On (1)' }).click();
    await expect(page.getByText('Add On Customer Co')).toBeVisible();
    await expect(page.getByText('Add-On', { exact: true })).toBeVisible();
    await expect(page.getByText('Unsigned Parent Co')).toHaveCount(0);
  });

  test('the Archived filter lists paid-in-full jobs with the Archived chip', async ({ page }) => {
    await openContracts(page);
    await page.getByRole('button', { name: 'Archived (1)' }).click();
    await expect(page.getByText('Paid In Full Co')).toBeVisible();
    await expect(page.getByText('Archived', { exact: true })).toBeVisible();
  });

  test('a paid-in-full job is not in the active All list', async ({ page }) => {
    await openContracts(page);
    await expect(page.getByText('Paid In Full Co')).toHaveCount(0);
    await expect(page.getByText('Unsigned Parent Co')).toBeVisible();
  });

  test('the row shows the contract total with the en-CA currency separator', async ({ page }) => {
    await openContracts(page);
    const row = page.getByText('Signed Customer Co').locator('xpath=ancestor::div[contains(@class,"flex")][1]/..');
    await expect(row).toContainText('2,260.00');
  });

  test('search narrows by customer name', async ({ page }) => {
    await openContracts(page);
    await page.getByPlaceholder('Search contracts by customer, quote #, or consultant...').fill('Signed Customer');
    await expect(page.getByText('Signed Customer Co')).toBeVisible();
    await expect(page.getByText('Unsigned Parent Co')).toHaveCount(0);
  });

  test('search narrows by quote number', async ({ page }) => {
    await openContracts(page);
    await page.getByPlaceholder('Search contracts by customer, quote #, or consultant...').fill('F-1003');
    await expect(page.getByText('Add On Customer Co')).toBeVisible();
    await expect(page.getByText('Signed Customer Co')).toHaveCount(0);
  });

  test('search narrows by consultant name', async ({ page }) => {
    await openContracts(page);
    await page.getByPlaceholder('Search contracts by customer, quote #, or consultant...').fill('Casey Manager');
    await expect(page.getByText('Signed Customer Co')).toBeVisible();
    await expect(page.getByText('Unsigned Parent Co')).toHaveCount(0);
  });

  test('a search with no match says so instead of showing a blank list', async ({ page }) => {
    await openContracts(page);
    await page.getByPlaceholder('Search contracts by customer, quote #, or consultant...').fill('zzz-no-such-contract');
    await expect(page.getByText('No contracts match this search.')).toBeVisible();
  });

  test('the unsigned banner counts the sold jobs still missing a signature', async ({ page }) => {
    await openContracts(page);
    await expect(page.getByText('3 sold jobs still need a signed contract.')).toBeVisible();
    await page.getByRole('button', { name: 'Show unsigned' }).click();
    await expect(page.getByText('Signed Customer Co')).toHaveCount(0);
  });

  test('no sold jobs renders the empty filter state, not a broken list', async ({ page }) => {
    await openContracts(page, { quotes: [] });
    await expect(page.getByText('No contracts match this filter.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'All (0)' })).toBeVisible();
  });
});

test.describe('Finance Hub — pulse, compliance and other tabs', () => {
  test('the overview renders the four finance pulse metrics', async ({ page }) => {
    await openFinance(page);
    for (const label of ['Sold Revenue', 'Unsigned Contracts', 'Overdue / At Risk', 'Non-Compliant Contractors']) {
      await expect(page.getByText(label, { exact: true })).toBeVisible();
    }
  });

  test('sold revenue is the sum of the in-range sold subtotals', async ({ page }) => {
    await openFinance(page);
    await expect(page.getByText('7,500.00')).toBeVisible();
    await expect(page.getByText('4 sold jobs in range')).toBeVisible();
  });

  test('a sold job whose quote date is over 60 days old counts as at risk', async ({ page }) => {
    await openFinance(page);
    const atRiskCard = page.getByText('Overdue / At Risk', { exact: true }).locator('xpath=ancestor::div[contains(@class,"cursor-pointer")][1]');
    await expect(atRiskCard).toContainText('1');
  });

  test('the unsigned contracts counter uses the server-side unsigned query', async ({ page }) => {
    const app = await openFinance(page);
    const unsignedCard = page.getByText('Unsigned Contracts', { exact: true }).locator('xpath=ancestor::div[contains(@class,"cursor-pointer")][1]');
    await expect(unsignedCard).toContainText('3');
    expect(app.reads.some((r) => r.entity === 'Quote' && r.suffix === 'count')).toBeTruthy();
  });

  test('all-compliant contractors show the green all-clear banner', async ({ page }) => {
    await openFinance(page);
    await tab(page, 'Subcontractors').click();
    await expect(page.getByText('All contractors compliant — no active payment holds.')).toBeVisible();
  });

  test('compliance issues are broken down into restricted installers and expired credentials', async ({ page }) => {
    await openFinance(page, {
      db: {
        Installer: [{ id: 'i1', name: 'Restricted One', is_restricted: true }],
        VendorCredential: [{ id: 'v1', status: 'Expired' }],
        CommissionDeduction: [],
      },
    });
    await tab(page, 'Subcontractors').click();
    await expect(page.getByText('2 compliance issue(s)')).toBeVisible();
    await expect(page.getByText('1 restricted installer(s) · 1 expired credential(s)')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Review Now' })).toBeVisible();
  });

  test('the payments tab states what it settles', async ({ page }) => {
    await openFinance(page);
    await tab(page, 'Payments').click();
    await expect(page.getByRole('heading', { name: 'Payments & Approvals' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Commissions Payable/ })).toBeVisible();
  });

  test('the reports tab names the material-cost threshold it reviews', async ({ page }) => {
    await openFinance(page, { highMaterialCost: { flagged: [], threshold_pct: 30 } });
    await tab(page, 'Reports').click();
    await expect(page.getByRole('heading', { name: 'Reports & Analytics' })).toBeVisible();
    await expect(page.getByText('Sold jobs where net material cost exceeds 30% of the job subtotal')).toBeVisible();
  });

  test('flagged material-cost jobs are counted on the reports tab', async ({ page }) => {
    await openFinance(page, {
      highMaterialCost: {
        threshold_pct: 30,
        flagged: [
          { id: 'hm1', customer_name: 'Costly Reno', quote_number: 'F-9001', subtotal: 1000, material_total: 800 },
          { id: 'hm2', customer_name: 'Costly Reno Two', quote_number: 'F-9002', subtotal: 1000, material_total: 700 },
        ],
      },
    });
    await tab(page, 'Reports').click();
    await expect(page.getByText('2 flagged')).toBeVisible();
  });
});