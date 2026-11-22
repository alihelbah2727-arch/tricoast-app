import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Finance collections — the overdue-payment register and the payment-hold list.
 *
 * Grounded in source (src/pages/OverduePayments.jsx):
 *  - Readable by admin, finance and contract_admin only; every other role gets
 *    the "Admin Access Required" panel instead of the register.
 *  - A row exists per UNPAID milestone that has an amount > 0, for a quote in
 *    Sold / Sold Paid in Full that has a QuoteReport carrying site_visit_date.
 *  - KPIs: Overdue Milestones = row count, Outstanding Amount = sum of those
 *    amounts, Affected Projects = distinct quote count (all over the FILTERED
 *    rows, which is why the search narrows the numbers too).
 *  - Duplicate QuoteReports for one quote collapse to the newest updated_date.
 *  - Badge reads "Due Today" at 0 days, otherwise "{n}d overdue".
 *
 * And in src/pages/PaymentHolds.jsx: total = restricted installers + expired
 * credentials, each list rendering its own empty state.
 *
 * Fully mocked — no production record is read or written.
 */

const pad = (n) => String(n).padStart(2, '0');
const dateOnly = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function daysAgo(n) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return dateOnly(d);
}

const quote = (id, extra = {}) => ({
  id,
  quote_number: 'TC-OD-' + id,
  customer_name: 'Customer ' + id,
  sales_rep_name: 'Jordan Rep',
  sales_rep_email: 'rep@example.invalid',
  renovation_type: '3PC Bathroom',
  status: 'Sold',
  is_active: true,
  is_deleted: false,
  region: 'Ontario',
  created_date: '2026-10-01T01:00:00Z',
  updated_date: '2026-10-01T01:00:00Z',
  ...extra,
});

const report = (id, quoteId, extra = {}) => ({
  id,
  quote_id: quoteId,
  site_visit_date: daysAgo(5),
  payment_1_amount: 0,
  payment_1_date: null,
  payment_2_amount: 0,
  payment_2_date: null,
  payment_3_amount: 0,
  payment_3_date: null,
  updated_date: '2026-10-10T01:00:00Z',
  ...extra,
});

const ADMIN = { id: 'fc-admin', email: 'admin@example.invalid', full_name: 'Fin Admin', role: 'admin', passcode_verified: true, region: 'Ontario', first_sign_in_date: '2026-01-01' };

async function openRegister(page, overrides = {}) {
  const app = await mockApp(page, {
    user: ADMIN,
    quotes: [quote('q1')],
    quoteReports: [report('r1', 'q1', { payment_1_amount: 4000, payment_2_amount: 4000 })],
    ...overrides,
  });
  await app.open('/overdue-payments');
  return app;
}

const kpi = (page, index) => page.locator('p.text-2xl').nth(index);
const rows = (page) => page.locator('tbody tr');

test.describe('overdue payments register', () => {
  test('renders the heading, KPI strip and filter bar', async ({ page }) => {
    await openRegister(page);
    await expect(page.getByRole('heading', { name: 'Overdue Payments' })).toBeVisible();
    await expect(page.getByPlaceholder('Search by customer, sales rep, or quote number...')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Download' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Print' })).toBeVisible();
  });

  test('counts one row per unpaid milestone, not per project', async ({ page }) => {
    await openRegister(page);
    await expect(rows(page)).toHaveCount(2);
    await expect(kpi(page, 0)).toHaveText('2');
  });

  test('sums the outstanding amount across the unpaid milestones', async ({ page }) => {
    await openRegister(page);
    await expect(kpi(page, 1)).toHaveText('8,000.00');
  });

  test('counts the affected projects once per quote', async ({ page }) => {
    await openRegister(page);
    await expect(kpi(page, 2)).toHaveText('1');
  });

  test('drops a milestone once its payment date is recorded', async ({ page }) => {
    await openRegister(page, {
      quoteReports: [report('r1', 'q1', { payment_1_amount: 4000, payment_1_date: '2026-10-20', payment_2_amount: 4000 })],
    });
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('2nd Payment (40%)');
  });

  test('ignores a milestone that carries no amount', async ({ page }) => {
    await openRegister(page, {
      quoteReports: [report('r1', 'q1', { payment_1_amount: 4000, payment_3_amount: 0 })],
    });
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByText('3rd Payment (20%)')).toHaveCount(0);
  });

  test('ignores a sold quote that has no payment report', async ({ page }) => {
    await openRegister(page, { quoteReports: [] });
    await expect(page.getByText('No overdue payments')).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
  });

  test('ignores a quote that has not been sold', async ({ page }) => {
    await openRegister(page, {
      quotes: [quote('q1', { status: 'Sent' })],
      quoteReports: [report('r1', 'q1', { payment_1_amount: 4000 })],
    });
    await expect(page.getByText('No overdue payments')).toBeVisible();
  });

  test('includes a job that is sold and paid in full', async ({ page }) => {
    await openRegister(page, {
      quotes: [quote('q1', { status: 'Sold Paid in Full' })],
      quoteReports: [report('r1', 'q1', { payment_1_amount: 4000 })],
    });
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Sold Paid in Full');
  });

  test('flags a site visit that happened today as Due Today', async ({ page }) => {
    await openRegister(page, {
      quoteReports: [report('r1', 'q1', { site_visit_date: daysAgo(0), payment_1_amount: 4000 })],
    });
    await expect(page.getByText('Due Today')).toBeVisible();
  });

  test('shows how many days a milestone is overdue', async ({ page }) => {
    await openRegister(page, {
      quoteReports: [report('r1', 'q1', { site_visit_date: daysAgo(12), payment_1_amount: 4000 })],
    });
    await expect(page.getByText(/^\d+d overdue$/)).toBeVisible();
  });

  test('prints the row identity: quote number, customer, rep, renovation and milestone', async ({ page }) => {
    await openRegister(page, {
      quotes: [quote('q1', { quote_number: 'TC-OD-9', customer_name: 'Overdue Client', sales_rep_name: 'Casey Manager', renovation_type: 'Full Kitchen Renovation' })],
      quoteReports: [report('r1', 'q1', { payment_1_amount: 4000 })],
    });
    const row = rows(page).first();
    await expect(row).toContainText('TC-OD-9');
    await expect(row).toContainText('Overdue Client');
    await expect(row).toContainText('Casey Manager');
    await expect(row).toContainText('Full Kitchen Renovation');
    await expect(row).toContainText('1st Payment (40%)');
  });

  test('summarises how many rows are shown of the total', async ({ page }) => {
    await openRegister(page);
    await expect(page.getByText('Showing 2 of 2 overdue milestones')).toBeVisible();
  });

  test('narrows the rows and the KPIs when searching a customer', async ({ page }) => {
    await openRegister(page, {
      quotes: [quote('q1', { customer_name: 'Alpha Client' }), quote('q2', { customer_name: 'Beta Client' })],
      quoteReports: [
        report('r1', 'q1', { payment_1_amount: 4000 }),
        report('r2', 'q2', { payment_1_amount: 1000 }),
      ],
    });
    await expect(rows(page)).toHaveCount(2);
    await page.getByPlaceholder('Search by customer, sales rep, or quote number...').fill('Alpha');
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByText('Showing 1 of 2 overdue milestones')).toBeVisible();
    await expect(kpi(page, 1)).toHaveText('4,000.00');
  });

  test('finds a milestone by its quote number', async ({ page }) => {
    await openRegister(page, {
      quotes: [quote('q1', { quote_number: 'TC-OD-111' }), quote('q2', { quote_number: 'TC-OD-222' })],
      quoteReports: [
        report('r1', 'q1', { payment_1_amount: 4000 }),
        report('r2', 'q2', { payment_1_amount: 1000 }),
      ],
    });
    await page.getByPlaceholder('Search by customer, sales rep, or quote number...').fill('TC-OD-222');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('TC-OD-222');
  });

  test('shows the empty state when a search matches nothing', async ({ page }) => {
    await openRegister(page);
    await page.getByPlaceholder('Search by customer, sales rep, or quote number...').fill('zzzz-no-match');
    await expect(page.getByText('No overdue payments')).toBeVisible();
    await expect(page.getByText('All payment milestones are on track.')).toBeVisible();
  });

  test('shows the empty state and zero KPIs when nothing is overdue', async ({ page }) => {
    await openRegister(page, { quotes: [], quoteReports: [] });
    await expect(page.getByText('No overdue payments')).toBeVisible();
    await expect(kpi(page, 0)).toHaveText('0');
    await expect(kpi(page, 1)).toHaveText('0.00');
    await expect(kpi(page, 2)).toHaveText('0');
  });

  test('disables Download and Print when there are no rows', async ({ page }) => {
    await openRegister(page, { quotes: [], quoteReports: [] });
    await expect(page.getByRole('button', { name: 'Download' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Print' })).toBeDisabled();
  });

  test('keeps a sales rep out of the register', async ({ page }) => {
    await openRegister(page, {
      user: { ...ADMIN, id: 'fc-rep', email: 'rep@example.invalid', role: 'user', full_name: 'Sales Rep' },
    });
    await expect(page.getByText('Admin Access Required')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Overdue Payments' })).toHaveCount(0);
  });

  test('lets a finance user read the register', async ({ page }) => {
    await openRegister(page, {
      user: { ...ADMIN, id: 'fc-fin', email: 'fin@example.invalid', role: 'finance', full_name: 'Finance User' },
    });
    await expect(page.getByRole('heading', { name: 'Overdue Payments' })).toBeVisible();
    await expect(rows(page)).toHaveCount(2);
  });

  test('lets a contract admin read the register', async ({ page }) => {
    await openRegister(page, {
      user: { ...ADMIN, id: 'fc-ca', email: 'ca@example.invalid', role: 'contract_admin', full_name: 'Contract Admin' },
    });
    await expect(page.getByRole('heading', { name: 'Overdue Payments' })).toBeVisible();
  });

  test('lists the oldest site visit first', async ({ page }) => {
    await openRegister(page, {
      quotes: [quote('q1', { customer_name: 'Recent Visit Co' }), quote('q2', { customer_name: 'Old Visit Co' })],
      quoteReports: [
        report('r1', 'q1', { site_visit_date: daysAgo(3), payment_1_amount: 1000 }),
        report('r2', 'q2', { site_visit_date: daysAgo(40), payment_1_amount: 2000 }),
      ],
    });
    await expect(rows(page).first()).toContainText('Old Visit Co');
    await expect(rows(page).nth(1)).toContainText('Recent Visit Co');
  });

  test('uses the most recently updated payment report for a quote', async ({ page }) => {
    await openRegister(page, {
      quoteReports: [
        report('r-old', 'q1', { payment_1_amount: 999, updated_date: '2026-01-01T01:00:00Z' }),
        report('r-new', 'q1', { payment_1_amount: 4000, updated_date: '2026-10-10T01:00:00Z' }),
      ],
    });
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('4,000.00');
    await expect(rows(page).first()).not.toContainText('999');
  });
});

test.describe('payment holds', () => {
  const restricted = [
    { id: 'i1', name: 'Restricted Rita', trade: 'Plumbing', email: 'rita@example.invalid', is_restricted: true, restriction_reason: 'Insurance lapsed' },
  ];
  const expired = [
    { id: 'c1', owner_name: 'Expired Eddie', credential_type: 'WSIB Clearance', expiry_date: '2026-09-01', issuing_authority: 'WSIB', status: 'Expired' },
  ];

  async function openHolds(page, overrides = {}) {
    const app = await mockApp(page, {
      user: ADMIN,
      quotes: [quote('q1')],
      db: {
        Installer: restricted,
        VendorCredential: expired,
        Vendor: [],
      },
      ...overrides,
    });
    await app.open('/payment-holds');
    return app;
  }

  test('counts every restriction and expiry in the total', async ({ page }) => {
    await openHolds(page);
    await expect(page.getByRole('heading', { name: 'Payment Holds' })).toBeVisible();
    await expect(kpi(page, 0)).toHaveText('2');
  });

  test('splits the total into restricted installers and expired credentials', async ({ page }) => {
    await openHolds(page, {
      db: {
        Installer: [...restricted, { id: 'i2', name: 'Second Restricted', trade: 'HVAC', is_restricted: true }],
        VendorCredential: expired,
        Vendor: [],
      },
    });
    await expect(kpi(page, 0)).toHaveText('3');
    await expect(kpi(page, 1)).toHaveText('2');
    await expect(kpi(page, 2)).toHaveText('1');
  });

  test('names each restricted installer with its trade, contact and reason', async ({ page }) => {
    await openHolds(page);
    const section = page.getByRole('heading', { name: 'Restricted Installers' }).locator('..').locator('..');
    await expect(section).toContainText('Restricted Rita');
    await expect(section).toContainText('Trade: Plumbing');
    await expect(section).toContainText('rita@example.invalid');
    await expect(section).toContainText('Insurance lapsed');
    await expect(section.getByText('Restricted', { exact: true })).toBeVisible();
  });

  test('names each expired credential with its type, expiry and issuer', async ({ page }) => {
    await openHolds(page);
    const section = page.getByRole('heading', { name: 'Expired Credentials' }).locator('..').locator('..');
    await expect(section).toContainText('Expired Eddie');
    await expect(section).toContainText('WSIB Clearance');
    await expect(section).toContainText('2026-09-01');
    await expect(section).toContainText('Issued by: WSIB');
  });

  test('shows both empty states when nobody is on hold', async ({ page }) => {
    await openHolds(page, { db: { Installer: [], VendorCredential: [], Vendor: [] } });
    await expect(page.getByText('No restricted installers at this time.')).toBeVisible();
    await expect(page.getByText('No expired credentials at this time.')).toBeVisible();
    await expect(kpi(page, 0)).toHaveText('0');
  });

  test('offers the two follow-up destinations', async ({ page }) => {
    await openHolds(page);
    await expect(page.getByRole('button', { name: 'Go to Operations Dashboard' })).toBeVisible();
    await page.getByRole('button', { name: 'Manage Contractors' }).click();
    await expect(page).toHaveURL(/\/contractors/);
  });
});