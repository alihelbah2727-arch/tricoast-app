import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Purchasing Hub — tab wiring, the sold-quote worklist, PM material requests
 * and material returns.
 *
 * Grounded in source:
 *  - PurchasingDashboard renders 9 primary + 2 secondary tabs and offers
 *    "Merge POs" / "Create PO" only to admin and po_orderer.
 *  - SoldQuotesList reads sold + sold-PIF quotes and marks P1 from the matching
 *    QuoteReport (payment_1_verified). Filters: All / Sold (NOT P1 verified) /
 *    P1 Verified / Add-on (getAddOnType). Search covers customer, quote #, rep
 *    and address. The footer prints "Showing {n} of {total} sold quotes".
 *  - PurchasingMaterialRequests lists MaterialRequest rows, defaults to the
 *    Pending filter, counts each status, and only offers Mark Fulfilled / Cancel
 *    while a request is pending. Both go through updateMaterialRequestStatus.
 *  - MaterialReturns derives its three KPI cards (Total Returns, Pending COGS
 *    Credit, Credited to Tri Coast) straight from cogs_credit_amount, and shows
 *    Mark Credited / Reject only to finance-like roles on pending rows.
 */

const TODAY = (() => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
})();

const adminUser = { id: 'pu-admin', email: 'admin@example.invalid', full_name: 'Purch Admin', role: 'admin', passcode_verified: true, region: 'Ontario', first_sign_in_date: '2026-01-01' };
const poUser = { ...adminUser, id: 'pu-po', email: 'po@example.invalid', full_name: 'PO Orderer', role: 'po_orderer' };
const financeUser = { ...adminUser, id: 'pu-fin', email: 'fin@example.invalid', full_name: 'Finance User', role: 'finance' };

const soldQuotes = [
  { id: 'sq1', quote_number: 'P-1001', customer_name: 'P1 Verified Co', customer_address: '11 Alpha Street', sales_rep_name: 'Jordan Rep', renovation_type: '3PC Bathroom', status: 'Sold', is_active: true, is_deleted: false, total: 1130, quote_date: TODAY, region: 'Ontario' },
  { id: 'sq2', quote_number: 'P-1002', customer_name: 'Awaiting P1 Co', customer_address: '22 Beta Street', sales_rep_name: 'Casey Manager', renovation_type: 'Full Kitchen Renovation', status: 'Sold', is_active: true, is_deleted: false, total: 2260, quote_date: TODAY, region: 'Ontario' },
  { id: 'sq3', quote_number: 'P-1003', customer_name: 'Afs Addon Co', sales_rep_name: 'Jordan Rep', renovation_type: 'AFS Add-on', parent_quote_id: 'sq1', status: 'Sold', is_active: true, is_deleted: false, total: 500, quote_date: TODAY, region: 'Ontario' },
];

const quoteReports = [{ id: 'rep1', quote_id: 'sq1', payment_1_verified: true }];

const materialRequests = [
  { id: 'mr1', status: 'pending', material_name: 'DensShield Panel', quantity: 4, qty_unit: 'Each', customer_name: 'P1 Verified Co', quote_number: 'P-1001', requested_by_name: 'PM Person', created_date: '2026-10-01T10:00:00Z', notes: 'Needed for wet wall', material_order_id: 'mo1' },
  { id: 'mr2', status: 'fulfilled', material_name: 'Sand Mix', quantity: 10, qty_unit: 'Each', customer_name: 'Awaiting P1 Co', quote_number: 'P-1002', requested_by_name: 'Other PM', created_date: '2026-10-02T10:00:00Z' },
  { id: 'mr3', status: 'cancelled', material_name: 'Tile Spacer', quantity: 2, qty_unit: 'Each', customer_name: 'Afs Addon Co', quote_number: 'P-1003', requested_by_name: 'PM Person', created_date: '2026-10-03T10:00:00Z' },
];

const materialReturns = [
  { id: 'ret1', status: 'Pending', material_name: 'Returned Tile', sku: 'TL-1', order_number: 'PO-7001', customer_name: 'P1 Verified Co', quantity_returned: 3, unit_cost: 25, cogs_credit_amount: 75, reason: 'Excess / Over-ordered', initiated_by: 'PM Person', created_date: '2026-10-04T10:00:00Z' },
  { id: 'ret2', status: 'Credited', material_name: 'Returned Mix', sku: 'MX-1', order_number: 'PO-7002', customer_name: 'Awaiting P1 Co', quantity_returned: 1, unit_cost: 50, cogs_credit_amount: 50, reason: 'Damaged', credited_by: 'finance@example.invalid', credited_at: '2026-10-05T10:00:00Z', initiated_by: 'PM Person', created_date: '2026-10-04T11:00:00Z' },
];

async function openHub(page, overrides = {}) {
  const app = await mockApp(page, {
    user: adminUser,
    quotes: soldQuotes,
    quoteReports,
    db: {
      MaterialRequest: materialRequests,
      MaterialReturn: materialReturns,
      MaterialOrder: [],
      MaterialLineItem: [],
      MaterialLineItemLog: [],
      RoughMaterialList: [],
    },
    ...overrides,
  });
  await app.open('/purchasing');
  await expect(page.getByRole('heading', { name: 'Purchasing Hub' })).toBeVisible();
  return app;
}

const tabBtn = (page, label) => page.getByRole('button', { name: label, exact: true });

test.describe('Purchasing Hub — shell', () => {
  test('renders the hub title and subtitle', async ({ page }) => {
    await openHub(page);
    await expect(page.getByText('All purchasing tools in one place')).toBeVisible();
  });

  test('renders every primary tab', async ({ page }) => {
    await openHub(page);
    for (const label of ['Job Tree', 'Standalone POs', 'Material Orders', 'PM Requests', 'Rough Materials', 'Material Edits', 'Sold Quotes', 'PO Tracking', 'Materials Status']) {
      await expect(tabBtn(page, label)).toBeVisible();
    }
  });

  test('renders the secondary tabs', async ({ page }) => {
    await openHub(page);
    await expect(tabBtn(page, 'Returns')).toBeVisible();
    await expect(tabBtn(page, 'Vendors')).toBeVisible();
  });

  test('an admin gets the Merge POs and Create PO actions', async ({ page }) => {
    await openHub(page);
    await expect(tabBtn(page, 'Merge POs')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create PO' }).first()).toBeVisible();
  });

  test('a po_orderer also gets the purchasing actions', async ({ page }) => {
    await openHub(page, { user: poUser });
    await expect(tabBtn(page, 'Merge POs')).toBeVisible();
  });

  test('a finance user gets no purchasing write actions', async ({ page }) => {
    await openHub(page, { user: financeUser });
    await expect(tabBtn(page, 'Merge POs')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Create PO', exact: true })).toHaveCount(0);
  });

  test('switching tabs swaps the rendered workspace', async ({ page }) => {
    await openHub(page);
    await tabBtn(page, 'Sold Quotes').click();
    await expect(page.getByText(/Showing \d+ of \d+ sold quotes/)).toBeVisible();
    await tabBtn(page, 'Returns').click();
    await expect(page.getByRole('heading', { name: 'Material Returns' })).toBeVisible();
    await expect(page.getByText(/Showing \d+ of \d+ sold quotes/)).toHaveCount(0);
  });
});

test.describe('Purchasing Hub — sold quotes worklist', () => {
  const openSold = async (page, overrides) => {
    await openHub(page, overrides);
    await tabBtn(page, 'Sold Quotes').click();
    await expect(page.getByPlaceholder('Search customer, quote #, rep, address...')).toBeVisible();
  };

  test('lists the sold jobs with their P1 state', async ({ page }) => {
    await openSold(page);
    await expect(page.getByText('P1 Verified Co')).toBeVisible();
    await expect(page.getByText('Awaiting P1 Co')).toBeVisible();
    await expect(page.getByText('✓ Verified')).toBeVisible();
  });

  test('an unverified job reads Pending in the P1 column', async ({ page }) => {
    await openSold(page);
    const row = page.getByRole('row', { name: /Awaiting P1 Co/ });
    await expect(row).toContainText('Pending');
  });

  test('the footer counts the visible rows against the full sold set', async ({ page }) => {
    await openSold(page);
    await expect(page.getByText('Showing 3 of 3 sold quotes')).toBeVisible();
  });

  test('the P1 Verified filter keeps only verified jobs', async ({ page }) => {
    await openSold(page);
    await page.getByRole('button', { name: 'P1 Verified', exact: true }).click();
    await expect(page.getByText('P1 Verified Co')).toBeVisible();
    await expect(page.getByText('Awaiting P1 Co')).toHaveCount(0);
  });

  test('the Sold filter keeps only jobs still awaiting P1', async ({ page }) => {
    await openSold(page);
    await page.getByRole('button', { name: 'Sold', exact: true }).click();
    await expect(page.getByText('Awaiting P1 Co')).toBeVisible();
    await expect(page.getByText('P1 Verified Co')).toHaveCount(0);
  });

  test('the Add-on filter keeps only add-on contracts', async ({ page }) => {
    await openSold(page);
    await page.getByRole('button', { name: 'Add-on', exact: true }).click();
    await expect(page.getByText('Afs Addon Co')).toBeVisible();
    await expect(page.getByText('P1 Verified Co')).toHaveCount(0);
  });

  test('search matches the customer name', async ({ page }) => {
    await openSold(page);
    await page.getByPlaceholder('Search customer, quote #, rep, address...').fill('Awaiting');
    await expect(page.getByText('Showing 1 of 3 sold quotes')).toBeVisible();
  });

  test('search matches the quote number', async ({ page }) => {
    await openSold(page);
    await page.getByPlaceholder('Search customer, quote #, rep, address...').fill('P-1003');
    await expect(page.getByText('Afs Addon Co')).toBeVisible();
    await expect(page.getByText('Awaiting P1 Co')).toHaveCount(0);
  });

  test('search matches the sales rep', async ({ page }) => {
    await openSold(page);
    await page.getByPlaceholder('Search customer, quote #, rep, address...').fill('Casey Manager');
    await expect(page.getByText('Showing 1 of 3 sold quotes')).toBeVisible();
  });

  test('search matches the job address', async ({ page }) => {
    await openSold(page);
    await page.getByPlaceholder('Search customer, quote #, rep, address...').fill('11 Alpha');
    await expect(page.getByText('Showing 1 of 3 sold quotes')).toBeVisible();
  });

  test('the row prints the sold total and the table has its column headers', async ({ page }) => {
    await openSold(page);
    await expect(page.getByRole('columnheader', { name: 'Quote #' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'P1' })).toBeVisible();
    const row = page.getByRole('row', { name: /P1 Verified Co/ });
    await expect(row).toContainText('1,130.00');
  });

  test('no sold jobs shows the empty state with a zero footer', async ({ page }) => {
    await openSold(page, { quotes: [], quoteReports: [] });
    await expect(page.getByText('No quotes found')).toBeVisible();
    await expect(page.getByText('Showing 0 of 0 sold quotes')).toBeVisible();
  });
});

test.describe('Purchasing Hub — PM material requests', () => {
  const openRequests = async (page, overrides) => {
    await openHub(page, overrides);
    await tabBtn(page, 'PM Requests').click();
    await expect(page.getByRole('heading', { name: 'Material Requests from PMs' })).toBeVisible();
  };

  test('the status pills count each request status plus the total', async ({ page }) => {
    await openRequests(page);
    await expect(page.getByRole('button', { name: 'Pending (1)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Fulfilled (1)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancelled (1)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'All (3)' })).toBeVisible();
  });

  test('the default filter is Pending', async ({ page }) => {
    await openRequests(page);
    await expect(page.getByText('DensShield Panel')).toBeVisible();
    await expect(page.getByText('Sand Mix')).toHaveCount(0);
  });

  test('a request shows its quantity and unit', async ({ page }) => {
    await openRequests(page);
    await expect(page.getByText('×4 Each')).toBeVisible();
  });

  test('a request shows the job it belongs to', async ({ page }) => {
    await openRequests(page);
    await expect(page.getByText('P1 Verified Co · P-1001')).toBeVisible();
  });

  test('a request records who asked for it', async ({ page }) => {
    await openRequests(page);
    await expect(page.getByText(/Requested by PM Person/)).toBeVisible();
  });

  test('notes are quoted on the request card', async ({ page }) => {
    await openRequests(page);
    await expect(page.getByText('"Needed for wet wall"')).toBeVisible();
  });

  test('a pending request offers fulfilment and cancellation', async ({ page }) => {
    await openRequests(page);
    await expect(page.getByRole('button', { name: 'Mark Fulfilled' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
  });

  test('a fulfilled request offers no status actions', async ({ page }) => {
    await openRequests(page);
    await page.getByRole('button', { name: 'Fulfilled (1)' }).click();
    await expect(page.getByText('Sand Mix')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark Fulfilled' })).toHaveCount(0);
  });

  test('Mark Fulfilled posts the request id and the fulfilled status', async ({ page }) => {
    const app = await openHub(page);
    await tabBtn(page, 'PM Requests').click();
    await page.getByRole('button', { name: 'Mark Fulfilled' }).click();
    const call = await app.waitForWrite((w) => w.fn === 'updateMaterialRequestStatus');
    expect(call.body).toEqual({ request_id: 'mr1', status: 'fulfilled' });
  });

  test('Cancel posts the cancelled status rather than deleting the row', async ({ page }) => {
    const app = await openHub(page);
    await tabBtn(page, 'PM Requests').click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    const call = await app.waitForWrite((w) => w.fn === 'updateMaterialRequestStatus');
    expect(call.body).toEqual({ request_id: 'mr1', status: 'cancelled' });
    expect(app.writes.some((w) => w.method === 'DELETE')).toBeFalsy();
  });

  test('search matches the material name', async ({ page }) => {
    await openRequests(page);
    await page.getByPlaceholder('Search material, job, PM...').fill('Sand Mix');
    await expect(page.getByText('Sand Mix')).toBeVisible();
    await expect(page.getByText('DensShield Panel')).toBeVisible();
    await expect(page.getByText('Tile Spacer')).toHaveCount(0);
  });

  test('search matches the requesting PM', async ({ page }) => {
    await openRequests(page);
    await page.getByRole('button', { name: 'All (3)' }).click();
    await page.getByPlaceholder('Search material, job, PM...').fill('Other PM');
    await expect(page.getByText('Sand Mix')).toBeVisible();
    await expect(page.getByText('DensShield Panel')).toHaveCount(0);
  });

  test('a filter with no matches says so', async ({ page }) => {
    await openRequests(page);
    await page.getByPlaceholder('Search material, job, PM...').fill('no-such-material');
    await expect(page.getByText('No material requests match this filter.')).toBeVisible();
  });
});

test.describe('Purchasing Hub — material returns', () => {
  const openReturns = async (page, overrides) => {
    await openHub(page, overrides);
    await tabBtn(page, 'Returns').click();
    await expect(page.getByRole('heading', { name: 'Material Returns' })).toBeVisible();
  };

  test('the KPI cards total returns and COGS credits by status', async ({ page }) => {
    await openReturns(page);
    await expect(page.getByText('Total Returns', { exact: true }).locator('..')).toContainText('2');
    await expect(page.getByText('Pending COGS Credit').locator('..')).toContainText('75.00');
    await expect(page.getByText('Credited to Tri Coast').locator('..')).toContainText('50.00');
  });

  test('the status filters carry their own counts', async ({ page }) => {
    await openReturns(page);
    await expect(page.getByRole('button', { name: /^All\s*2$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Pending\s*1$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Credited\s*1$/ })).toBeVisible();
  });

  test('a return row prints the PO, customer, quantity and COGS credit', async ({ page }) => {
    await openReturns(page);
    await expect(page.getByText('PO-7001')).toBeVisible();
    await expect(page.getByText('Qty: 3')).toBeVisible();
    await expect(page.getByText('COGS Credit: $75.00')).toBeVisible();
  });

  test('a pending return can be marked credited by finance', async ({ page }) => {
    const app = await openReturns(page);
    await page.getByRole('button', { name: 'Mark Credited' }).click();
    const call = await app.waitForWrite((w) => w.entity === 'MaterialReturn' && w.method === 'PUT');
    expect(call.suffix).toBe('ret1');
    expect(call.body.status).toBe('Credited');
  });

  test('a pending return can be rejected without crediting it', async ({ page }) => {
    const app = await openReturns(page);
    await page.getByRole('button', { name: 'Reject' }).click();
    const call = await app.waitForWrite((w) => w.entity === 'MaterialReturn' && w.method === 'PUT');
    expect(call.body).toEqual({ status: 'Rejected' });
  });

  test('a credited return records who credited it', async ({ page }) => {
    await openReturns(page);
    await page.getByRole('button', { name: /^Credited\s*1$/ }).click();
    await expect(page.getByText(/Credited by finance@example.invalid/)).toBeVisible();
  });

  test('no returns shows the empty state', async ({ page }) => {
    await openReturns(page, { db: { MaterialRequest: materialRequests, MaterialReturn: [], MaterialOrder: [], MaterialLineItem: [], MaterialLineItemLog: [], RoughMaterialList: [] } });
    await expect(page.getByText('No returns found')).toBeVisible();
  });
});