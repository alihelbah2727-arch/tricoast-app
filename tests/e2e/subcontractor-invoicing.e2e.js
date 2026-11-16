import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Subcontractor Invoicing (src/pages/SubcontractorInvoicing.jsx and the
 * compoents under src/components/invoicing/).
 *
 * Everything the page shows comes from one payload — the getSubcontractorInvoicing
 * function — so a login with no linked subcontractor record gets the "no record"
 * panel and never the dashboard. Trade rows carry their own status:
 *   Reconciled      — invoiced equals the trade value and nothing is outstanding
 *   Over-invoiced   — variance above a cent
 *   Not invoiced    — nothing invoiced yet against a priced trade
 *   Needs invoicing — everything else
 *
 * Fully mocked — no production record is read or written.
 */

const SUB = {
  id: 'si-sub',
  email: 'sam@example.invalid',
  full_name: 'Sam Sub',
  role: 'subcontractor',
  passcode_verified: true,
  region: 'Ontario',
  first_sign_in_date: '2026-01-01',
};

const tradeRow = (extra = {}) => ({
  jobId: 'j1',
  quoteNumber: 'TC-5001',
  customerName: 'Dana Client',
  trade: 'Plumbing',
  position: 4000,
  invoiced: 0,
  paid: 0,
  balance: 4000,
  uninvoiced: 4000,
  variance: 0,
  ...extra,
});

const payload = (extra = {}) => ({
  subcontractor: { id: 's1', name: 'Sam Sub Co', email: 'sam@example.invalid' },
  jobs: [{ id: 'j1', quoteNumber: 'TC-5001', customerName: 'Dana Client' }],
  rows: [],
  invoices: [],
  payouts: [],
  totals: { position: 0, invoiced: 0, paid: 0, balance: 0, uninvoiced: 0, variance: 0 },
  ...extra,
});

async function open(page, data) {
  const app = await mockApp(page, {
    user: SUB,
    subcontractorInvoicing: data,
  });
  await app.open('/invoicing');
  return app;
}

const kpi = (page, index) => page.locator('p.text-xl').nth(index);

test.describe('subcontractor invoicing — shell', () => {
  test('renders the heading, subtitle and the New Invoice action', async ({ page }) => {
    await open(page, payload());
    await expect(page.getByRole('heading', { name: 'Invoicing' })).toBeVisible();
    await expect(page.getByText('Invoice your jobs, track payouts, and reconcile job costs')).toBeVisible();
    await expect(page.getByRole('button', { name: 'New Invoice' })).toBeVisible();
  });

  test('tells an unlinked login there is no subcontractor record', async ({ page }) => {
    await open(page, {});
    await expect(page.getByText('No subcontractor record linked to your login')).toBeVisible();
    await expect(page.getByText('Job Cost Reconciliation')).toHaveCount(0);
  });
});

test.describe('subcontractor invoicing — KPIs', () => {
  test('renders the four money KPIs from the payload totals', async ({ page }) => {
    await open(page, payload({ totals: { position: 10000, invoiced: 2500, paid: 1000, balance: 9000 } }));
    await expect(page.getByText('Job Value')).toBeVisible();
    await expect(page.getByText('Invoiced', { exact: true })).toBeVisible();
    await expect(page.getByText('Paid Out')).toBeVisible();
    await expect(page.getByText('Balance Due')).toBeVisible();
    await expect(kpi(page, 0)).toHaveText('10,000.00');
    await expect(kpi(page, 1)).toHaveText('2,500.00');
    await expect(kpi(page, 2)).toHaveText('1,000.00');
    await expect(kpi(page, 3)).toHaveText('9,000.00');
  });

  test('renders zero KPIs when the payload carries no totals', async ({ page }) => {
    await open(page, payload());
    await expect(kpi(page, 0)).toHaveText('0.00');
  });
});

test.describe('subcontractor invoicing — cost reconciliation', () => {
  test('renders the reconciliation section with its column headers', async ({ page }) => {
    await open(page, payload({ rows: [tradeRow()] }));
    await expect(page.getByText('Job Cost Reconciliation')).toBeVisible();
    for (const header of ['Trade', 'Job Value', 'Invoiced', 'Paid', 'Balance', 'Status']) {
      await expect(page.getByRole('columnheader', { name: header })).toBeVisible();
    }
  });

  test('groups the trade row under its job quote number and customer', async ({ page }) => {
    await open(page, payload({ rows: [tradeRow()] }));
    await expect(page.getByText('TC-5001')).toBeVisible();
    await expect(page.getByText('Dana Client')).toBeVisible();
    await expect(page.getByText('Plumbing', { exact: true })).toBeVisible();
  });

  test('marks a priced trade with nothing invoiced as Not invoiced', async ({ page }) => {
    await open(page, payload({ rows: [tradeRow()] }));
    await expect(page.getByText('Not invoiced')).toBeVisible();
  });

  test('marks a trade invoiced above its value as Over-invoiced', async ({ page }) => {
    await open(page, payload({
      rows: [tradeRow({ invoiced: 4500, balance: -500, variance: 500 })],
    }));
    await expect(page.getByText('Over-invoiced')).toBeVisible();
  });

  test('shows the empty reconciliation state when no trade is priced', async ({ page }) => {
    await open(page, payload({ rows: [] }));
    await expect(page.getByText('No priced trade work on your jobs yet')).toBeVisible();
  });

  test('opens the New Invoice dialog from a trade row', async ({ page }) => {
    await open(page, payload({ rows: [tradeRow()] }));
    await page.getByRole('button', { name: 'Invoice' }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('dialog').getByText('New Invoice')).toBeVisible();
  });
});

test.describe('subcontractor invoicing — history', () => {
  test('shows the empty invoice history', async ({ page }) => {
    await open(page, payload());
    await expect(page.getByText('No invoices submitted yet')).toBeVisible();
  });

  test('lists a submitted invoice with its number, trade and review state', async ({ page }) => {
    await open(page, payload({
      invoices: [{
        id: 'inv1',
        invoiceNumber: 'INV-1001',
        trade: 'Plumbing',
        status: 'pending',
        invoiceDate: '2026-10-05',
        quoteNumber: 'TC-5001',
        customerName: 'Dana Client',
        description: 'Rough-in complete',
      }],
    }));
    const history = page.getByText('Invoice History').locator('..').locator('..');
    await expect(history).toContainText('INV-1001');
    await expect(history).toContainText('Pending Review');
    await expect(history).toContainText('TC-5001');
    await expect(history).toContainText('Rough-in complete');
  });

  test('labels an approved invoice as Approved', async ({ page }) => {
    await open(page, payload({
      invoices: [{ id: 'inv2', invoiceNumber: 'INV-1002', status: 'approved', invoiceDate: '2026-10-06' }],
    }));
    await expect(page.getByText('Approved', { exact: true })).toBeVisible();
  });

  test('labels a rejected invoice as Rejected', async ({ page }) => {
    await open(page, payload({
      invoices: [{ id: 'inv3', invoiceNumber: 'INV-1003', status: 'rejected', invoiceDate: '2026-10-07' }],
    }));
    await expect(page.getByText('Rejected', { exact: true })).toBeVisible();
  });

  test('shows the empty payout history', async ({ page }) => {
    await open(page, payload());
    await expect(page.getByText('No payouts released yet')).toBeVisible();
  });

  test('lists a released payout against its job', async ({ page }) => {
    await open(page, payload({
      payouts: [{
        id: 'p1',
        quoteNumber: 'TC-5001',
        trade: 'Plumbing',
        date: '2026-10-12',
        customerName: 'Dana Client',
        note: 'Progress payment',
      }],
    }));
    const payouts = page.getByText('Payouts Received').locator('..').locator('..');
    await expect(payouts).toContainText('TC-5001');
    await expect(payouts).toContainText('Progress payment');
  });
});