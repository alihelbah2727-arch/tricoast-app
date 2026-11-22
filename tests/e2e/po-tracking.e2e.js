import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * PO Tracking (src/pages/POTracking.jsx).
 *
 * The page derives a lifecycle from the MaterialOrder's real fields, in this
 * order — so the precedence is asserted, not just the happy path:
 *   received — po_status 'Received' OR materials_arrived_date set
 *   ordered  — po_status 'Ordered'
 *   sent     — po_email_sent_date set
 *   created  — none of the above
 * KPIs: Total POs = every order, Sent / Ordered = sent + ordered,
 * On Order = ordered only, Fully Received = received.
 *
 * Fully mocked — no production record is read or written.
 */

const ADMIN = {
  id: 'pot-admin',
  email: 'admin@example.invalid',
  full_name: 'PO Admin',
  role: 'admin',
  passcode_verified: true,
  region: 'Ontario',
  first_sign_in_date: '2026-01-01',
};

const order = (id, extra = {}) => ({
  id,
  order_number: `PO-${id}`,
  vendor_name: 'Acme Supply',
  customer_name: `Customer ${id}`,
  quote_id: '',
  po_status: '',
  po_email_sent_date: null,
  delivery_date: null,
  materials_arrived_date: null,
  total_amount: 0,
  created_date: '2026-10-01T01:00:00Z',
  ...extra,
});

async function open(page, orders, extra = {}) {
  const app = await mockApp(page, {
    user: ADMIN,
    db: { MaterialOrder: orders, Quote: extra.quotes || [], ...(extra.db || {}) },
    ...extra,
  });
  await app.open('/po-tracking');
  return app;
}

const kpi = (page, index) => page.locator('p.text-xl').nth(index);
const rows = (page) => page.locator('tbody tr');
const statusSelect = (page) => page.getByRole('combobox').nth(0);

test.describe('po tracking — layout', () => {
  test('renders the heading, subtitle and four KPI labels', async ({ page }) => {
    await open(page, [order('o1')]);
    await expect(page.getByRole('heading', { name: 'PO Tracking' })).toBeVisible();
    await expect(page.getByText('Monitor the status of all purchase orders from creation to delivery')).toBeVisible();
    await expect(page.getByText('Total POs')).toBeVisible();
    await expect(page.getByText('Sent / Ordered')).toBeVisible();
    await expect(page.getByText('On Order')).toBeVisible();
    await expect(page.getByText('Fully Received')).toBeVisible();
  });

  test('renders the search box and the status filter', async ({ page }) => {
    await open(page, [order('o1')]);
    await expect(page.getByPlaceholder('Search by order #, vendor, quote, or customer...')).toBeVisible();
    await expect(statusSelect(page)).toBeVisible();
  });

  test('renders the table headers', async ({ page }) => {
    await open(page, [order('o1')]);
    for (const header of ['Order #', 'Vendor', 'Customer / Quote', 'Sent', 'Expected', 'Total', 'Status', 'Actions']) {
      await expect(page.getByRole('columnheader', { name: header })).toBeVisible();
    }
  });
});

test.describe('po tracking — lifecycle derivation', () => {
  test('counts every order as a total PO', async ({ page }) => {
    await open(page, [order('o1'), order('o2'), order('o3')]);
    await expect(rows(page)).toHaveCount(3);
    await expect(kpi(page, 0)).toHaveText('3');
  });

  test('marks an untouched order as Created', async ({ page }) => {
    await open(page, [order('o1')]);
    await expect(rows(page).first()).toContainText('Created');
  });

  test('marks an order as Sent once the PO email date is set', async ({ page }) => {
    await open(page, [order('o1', { po_email_sent_date: '2026-10-02T09:00:00Z' })]);
    await expect(rows(page).first()).toContainText('Sent');
    await expect(kpi(page, 1)).toHaveText('1');
  });

  test('marks an order as Ordered once po_status is Ordered', async ({ page }) => {
    await open(page, [order('o1', { po_status: 'Ordered', po_email_sent_date: '2026-10-02T09:00:00Z' })]);
    await expect(rows(page).first()).toContainText('Ordered');
    await expect(kpi(page, 2)).toHaveText('1');
  });

  test('treats a materials-arrived date as Fully Received', async ({ page }) => {
    await open(page, [order('o1', { materials_arrived_date: '2026-10-09' })]);
    await expect(rows(page).first()).toContainText('Received');
    await expect(kpi(page, 3)).toHaveText('1');
  });

  test('lets Received win over an Ordered status', async ({ page }) => {
    await open(page, [order('o1', { po_status: 'Ordered', materials_arrived_date: '2026-10-09' })]);
    await expect(rows(page).first()).toContainText('Received');
    await expect(kpi(page, 2)).toHaveText('0');
  });

  test('leaves a Received order out of the On Order count', async ({ page }) => {
    await open(page, [
      order('o1', { po_status: 'Received' }),
      order('o2', { po_status: 'Ordered' }),
    ]);
    await expect(kpi(page, 2)).toHaveText('1');
    await expect(kpi(page, 3)).toHaveText('1');
  });

  test('counts sent and ordered together in Sent / Ordered', async ({ page }) => {
    await open(page, [
      order('o1', { po_email_sent_date: '2026-10-02T09:00:00Z' }),
      order('o2', { po_status: 'Ordered' }),
      order('o3'),
    ]);
    await expect(kpi(page, 1)).toHaveText('2');
  });
});

test.describe('po tracking — row content', () => {
  test('prints the order number, vendor and customer', async ({ page }) => {
    await open(page, [order('o1', { order_number: 'PO-9001', vendor_name: 'Northline Tile', customer_name: 'Dana Client' })]);
    const row = rows(page).first();
    await expect(row).toContainText('PO-9001');
    await expect(row).toContainText('Northline Tile');
    await expect(row).toContainText('Dana Client');
  });

  test('prints the linked quote number under the customer', async ({ page }) => {
    await open(page, [order('o1', { quote_id: 'q1' })], {
      quotes: [{ id: 'q1', quote_number: 'TC-4242' }],
    });
    await expect(rows(page).first()).toContainText('TC-4242');
  });

  test('formats the order total as currency without a currency symbol', async ({ page }) => {
    await open(page, [order('o1', { total_amount: 1234.5 })]);
    await expect(rows(page).first()).toContainText('1,234.50');
  });

  test('shows an em dash when the order carries no total', async ({ page }) => {
    await open(page, [order('o1')]);
    await expect(rows(page).first()).toContainText('—');
  });

  test('formats the expected delivery date', async ({ page }) => {
    await open(page, [order('o1', { delivery_date: '2026-10-01' })]);
    await expect(rows(page).first()).toContainText('Oct 1, 2026');
  });

  test('formats the date the PO was sent', async ({ page }) => {
    await open(page, [order('o1', { po_email_sent_date: '2026-10-02T09:00:00Z' })]);
    await expect(rows(page).first()).toContainText('Oct 2, 2026');
  });
});

test.describe('po tracking — filtering', () => {
  test('finds an order by its number', async ({ page }) => {
    await open(page, [order('o1', { order_number: 'PO-1111' }), order('o2', { order_number: 'PO-2222' })]);
    await page.getByPlaceholder('Search by order #, vendor, quote, or customer...').fill('PO-2222');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('PO-2222');
  });

  test('finds an order by its vendor', async ({ page }) => {
    await open(page, [
      order('o1', { vendor_name: 'Northline Tile' }),
      order('o2', { vendor_name: 'Bright Plumbing' }),
    ]);
    await page.getByPlaceholder('Search by order #, vendor, quote, or customer...').fill('bright');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Bright Plumbing');
  });

  test('finds an order by its customer', async ({ page }) => {
    await open(page, [
      order('o1', { customer_name: 'Dana Client' }),
      order('o2', { customer_name: 'Lee Client' }),
    ]);
    await page.getByPlaceholder('Search by order #, vendor, quote, or customer...').fill('Dana');
    await expect(rows(page)).toHaveCount(1);
  });

  test('finds an order by its linked quote number', async ({ page }) => {
    await open(page, [order('o1', { quote_id: 'q1' }), order('o2', { quote_id: 'q2' })], {
      quotes: [
        { id: 'q1', quote_number: 'TC-1000' },
        { id: 'q2', quote_number: 'TC-2000' },
      ],
    });
    await page.getByPlaceholder('Search by order #, vendor, quote, or customer...').fill('TC-2000');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('TC-2000');
  });

  test('narrows the table to one status', async ({ page }) => {
    await open(page, [
      order('o1', { po_status: 'Received' }),
      order('o2'),
      order('o3', { po_status: 'Ordered' }),
    ]);
    await statusSelect(page).click();
    await page.getByRole('option', { name: 'Received', exact: true }).click();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Received');
  });

  test('offers a vendor filter only once orders carry vendors', async ({ page }) => {
    await open(page, [order('o1', { vendor_name: '' })]);
    await expect(page.getByRole('combobox')).toHaveCount(1);
  });

  test('filters the table by vendor', async ({ page }) => {
    await open(page, [
      order('o1', { vendor_name: 'Acme Supply' }),
      order('o2', { vendor_name: 'Beta Vendor' }),
    ]);
    await page.getByRole('combobox').nth(1).click();
    await page.getByRole('option', { name: 'Beta Vendor', exact: true }).click();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText('Beta Vendor');
  });

  test('keeps the KPIs on the full set while the table is filtered', async ({ page }) => {
    await open(page, [order('o1', { po_status: 'Received' }), order('o2')]);
    await statusSelect(page).click();
    await page.getByRole('option', { name: 'Received', exact: true }).click();
    await expect(rows(page)).toHaveCount(1);
    await expect(kpi(page, 0)).toHaveText('2');
  });

  test('shows the empty state when a search matches nothing', async ({ page }) => {
    await open(page, [order('o1')]);
    await page.getByPlaceholder('Search by order #, vendor, quote, or customer...').fill('zzz-no-match');
    await expect(page.getByText('No purchase orders found.')).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
  });

  test('shows the empty state with no orders at all', async ({ page }) => {
    await open(page, []);
    await expect(page.getByText('No purchase orders found.')).toBeVisible();
    await expect(kpi(page, 0)).toHaveText('0');
  });
});

test.describe('po tracking — actions', () => {
  test('opens the order editor from the View action', async ({ page }) => {
    await open(page, [order('o1')]);
    await page.getByRole('button', { name: 'View' }).first().click();
    await expect(page).toHaveURL(/\/material-order-edit\/o1/);
  });
});