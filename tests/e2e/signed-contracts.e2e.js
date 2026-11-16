import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Signed contracts register (Batch C1).
 *
 * Assertions pinned to src/pages/SignedContracts.jsx: signed quotes are those
 * carrying customer_signature or signed_contract_url; the signed and unsigned
 * KPI cards; the signed table (incl. the admin-only Sales Rep column, the
 * ADMIN_OVERRIDE / Manual Upload badges, Pending rep signature); search and
 * filters; the per-renovation drill-down; the Upload History dialog; and the
 * admin "Mark Signed" override that writes the Quote plus an audit log.
 *
 * Fully mocked; no production contract is read or written.
 */

const admin = { role: 'admin' };
const rep = {
  id: 'r1',
  email: 'rep@example.invalid',
  full_name: 'Rep User',
  role: 'user',
  region: 'Ontario',
};

const SIG = 'data:image/png;base64,AAA';

const signedBoth = {
  id: 'sc1', quote_number: 'Q1001', customer_name: 'Alice Anderson',
  customer_email: 'alice@example.invalid', renovation_type: '4 Piece Bathroom',
  total: 12000, quote_date: '2026-10-01', sold_date: '2026-10-01',
  sales_rep_name: 'Sam Seller', status: 'Sold',
  customer_signature: SIG, rep_signature: SIG,
  customer_signature_date: '2026-10-02', rep_signature_date: '2026-10-03',
};

const signedAwaitingRep = {
  id: 'sc2', quote_number: 'Q1002', customer_name: 'Bob Brooks',
  renovation_type: '3PC Bathroom', total: 8000,
  quote_date: '2026-10-05', sold_date: '2026-10-05',
  sales_rep_name: 'Sam Seller', status: 'Sold', customer_signature: SIG,
};

const adminOverride = {
  id: 'sc3', quote_number: 'Q1004', customer_name: 'Dan Doyle',
  renovation_type: 'Powder Room', total: 3000,
  quote_date: '2026-09-20', sold_date: '2026-09-20',
  sales_rep_name: 'Sam Seller', status: 'Sold', customer_signature: 'ADMIN_OVERRIDE',
};

const manualUpload = {
  id: 'sc4', quote_number: 'Q1005', customer_name: 'Eve Ellis',
  renovation_type: 'Tile Install', total: 2000,
  quote_date: '2026-09-25', sold_date: '2026-09-25',
  sales_rep_name: 'Sam Seller', status: 'Sold',
  signed_contract_url: 'https://example.invalid/contract.pdf',
};

const unsigned = {
  id: 'un1', quote_number: 'Q1003', customer_name: 'Cara Chen',
  renovation_type: 'Full Kitchen Renovation', region: 'Ottawa', total: 5000,
  quote_date: '2026-10-20', sold_date: '2026-10-20',
  sales_rep_name: 'Sam Seller', status: 'Sold', is_active: true,
};

const allQuotes = () => [signedBoth, signedAwaitingRep, adminOverride, manualUpload, unsigned];

async function openRegister(page, { user = admin, quotes = allQuotes(), uploadLogs = [] } = {}) {
  const f = await mockApp(page, { user, quotes, db: { SignedContractUploadLog: uploadLogs } });
  await f.open('/signed-contracts');
  await expect(page.getByRole('heading', { name: 'Signed Contracts' })).toBeVisible();
  return f;
}

const kpiValue = (page, label) =>
  page.getByText(label, { exact: true }).locator('xpath=preceding-sibling::p[1]');

test.describe('Signed contracts — shell', () => {
  test('renders the register heading and signed count', async ({ page }) => {
    const f = await openRegister(page);
    await expect(page.getByRole('heading', { name: 'Signed Contracts' })).toBeVisible();
    await expect(page.getByText('4 contracts signed by customers')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('renders both register tabs with their counts', async ({ page }) => {
    const f = await openRegister(page);
    await expect(page.getByRole('button', { name: 'Signed Contracts (4)' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Unsigned Sold Jobs/ })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('opens on the signed tab', async ({ page }) => {
    const f = await openRegister(page);
    await expect(page.getByText('Fully signed (both parties)')).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Customer Signed' })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('reads sold quotes from the Quote entity', async ({ page }) => {
    const f = await openRegister(page);
    await expect.poll(() => f.reads.filter((r) => r.entity === 'Quote').length).toBeGreaterThan(0);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Signed contracts — KPIs', () => {
  test('counts fully signed contracts', async ({ page }) => {
    const f = await openRegister(page);
    await expect(kpiValue(page, 'Fully signed (both parties)')).toHaveText('2');
    expect(f.errors).toEqual([]);
  });

  test('counts contracts awaiting the rep signature', async ({ page }) => {
    const f = await openRegister(page);
    await expect(kpiValue(page, 'Awaiting rep signature')).toHaveText('2');
    expect(f.errors).toEqual([]);
  });

  test('counts total customer-signed contracts', async ({ page }) => {
    const f = await openRegister(page);
    await expect(kpiValue(page, 'Total customer-signed')).toHaveText('4');
    expect(f.errors).toEqual([]);
  });

  test('sums the total contract value', async ({ page }) => {
    const f = await openRegister(page);
    await expect(kpiValue(page, 'Total contract value')).toHaveText('25,000.00');
    expect(f.errors).toEqual([]);
  });

  test('the unsigned KPI jumps to the unsigned tab', async ({ page }) => {
    const f = await openRegister(page);
    await expect(kpiValue(page, 'Unsigned sold jobs')).toHaveText('3');
    await page.getByText('Unsigned sold jobs', { exact: true }).click();
    await expect(page.getByText('Total outstanding')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Signed contracts — signed table', () => {
  test('renders the signed table columns', async ({ page }) => {
    const f = await openRegister(page);
    const table = page.getByRole('table');
    for (const heading of [
      'Quote #', 'Customer', 'Sales Rep', 'Renovation', 'Total',
      'Sold Date', 'Customer Signed', 'Rep Signed', 'Signatures', 'Actions',
    ]) {
      await expect(table.getByRole('columnheader', { name: heading })).toBeVisible();
    }
    expect(f.errors).toEqual([]);
  });

  test('renders seeded contract rows', async ({ page }) => {
    const f = await openRegister(page);
    const table = page.getByRole('table');
    await expect(table.getByText('Q1001')).toBeVisible();
    await expect(table.getByText('Alice Anderson')).toBeVisible();
    await expect(table.getByText('4 Piece Bathroom')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('marks a rep-signed contract Signed and an unsigned rep side Pending', async ({ page }) => {
    const f = await openRegister(page);
    const both = page.getByRole('table').locator('tbody tr').filter({ hasText: 'Q1001' });
    const awaiting = page.getByRole('table').locator('tbody tr').filter({ hasText: 'Q1002' });
    await expect(both.getByText('Pending')).toHaveCount(0);
    await expect(awaiting.getByText('Pending')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('shows the Admin Override badge for an overridden contract', async ({ page }) => {
    const f = await openRegister(page);
    await expect(page.getByRole('table').getByText('Admin Override')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('shows a Manual Upload link when a signed PDF was uploaded', async ({ page }) => {
    const f = await openRegister(page);
    const link = page.getByRole('table').getByRole('link', { name: /Manual Upload/ });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', 'https://example.invalid/contract.pdf');
    expect(f.errors).toEqual([]);
  });

  test('hides the Sales Rep column from a non-admin', async ({ page }) => {
    const f = await openRegister(page, { user: rep });
    await expect(page.getByRole('columnheader', { name: 'Sales Rep' })).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: 'Customer' })).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Signed contracts — search and filters', () => {
  test('filters by customer name', async ({ page }) => {
    const f = await openRegister(page);
    await page.getByPlaceholder('Search by customer, quote #, or sales rep...').fill('Bob');
    const table = page.getByRole('table');
    await expect(table.getByText('Q1002')).toBeVisible();
    await expect(table.getByText('Q1001')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('filters by quote number', async ({ page }) => {
    const f = await openRegister(page);
    await page.getByPlaceholder('Search by customer, quote #, or sales rep...').fill('Q1005');
    await expect(page.getByRole('table').getByText('Eve Ellis')).toBeVisible();
    await expect(page.getByRole('table').getByText('Alice Anderson')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('shows the empty state when nothing matches', async ({ page }) => {
    const f = await openRegister(page);
    await page.getByPlaceholder('Search by customer, quote #, or sales rep...').fill('zz-no-match');
    await expect(page.getByText('No signed contracts found')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('offers the renovation and region filters', async ({ page }) => {
    const f = await openRegister(page);
    await expect(page.getByText('All renovation types')).toBeVisible();
    await expect(page.getByText('All regions')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('shows an empty register when no contract is signed yet', async ({ page }) => {
    const f = await openRegister(page, { quotes: [unsigned] });
    await expect(page.getByText('0 contracts signed by customers')).toBeVisible();
    await expect(page.getByText('No signed contracts found')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Signed contracts — per-renovation totals', () => {
  test('expands the per-renovation breakdown for a contract', async ({ page }) => {
    const f = await openRegister(page);
    const row = page.getByRole('table').locator('tbody tr').filter({ hasText: 'Q1001' });
    await row.getByTitle('Per-renovation totals').click();
    await expect(page.getByText('Per-renovation totals')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('loading the breakdown reads the quote line items', async ({ page }) => {
    const f = await openRegister(page);
    const row = page.getByRole('table').locator('tbody tr').filter({ hasText: 'Q1001' });
    await row.getByTitle('Per-renovation totals').click();
    await expect
      .poll(() => f.reads.filter((r) => ['ServiceLineItem', 'MaterialLineItem'].includes(r.entity)).length)
      .toBeGreaterThan(0);
    expect(f.errors).toEqual([]);
  });

  test('clicking the total again collapses the breakdown', async ({ page }) => {
    const f = await openRegister(page);
    const row = page.getByRole('table').locator('tbody tr').filter({ hasText: 'Q1001' });
    const total = row.getByTitle('Per-renovation totals');
    await total.click();
    await expect(page.getByText('Per-renovation totals')).toBeVisible();
    await total.click();
    await expect(page.getByText('Per-renovation totals')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Signed contracts — upload history', () => {
  test('opens the Upload History dialog for a contract', async ({ page }) => {
    const f = await openRegister(page);
    const row = page.getByRole('table').locator('tbody tr').filter({ hasText: 'Q1001' });
    await row.getByRole('button', { name: 'Log' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Upload History - Q1001')).toBeVisible();
    await expect(dialog.getByText('No upload history')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('lists an uploaded contract in the history', async ({ page }) => {
    const f = await openRegister(page, {
      uploadLogs: [{
        id: 'log1', quote_id: 'sc1', quote_number: 'Q1001',
        uploaded_by_name: 'Ophelia Ops', uploaded_by_email: 'ops@example.invalid',
        uploaded_date: '2026-10-04',
      }],
    });
    const row = page.getByRole('table').locator('tbody tr').filter({ hasText: 'Q1001' });
    await row.getByRole('button', { name: 'Log' }).click();
    await expect(page.getByRole('dialog').getByText('Ophelia Ops')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('View opens the quote preview for that contract', async ({ page }) => {
    const f = await openRegister(page);
    const row = page.getByRole('table').locator('tbody tr').filter({ hasText: 'Q1001' });
    await row.getByRole('button', { name: 'View' }).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe('/quote-preview/sc1');
    expect(f.errors).toEqual([]);
  });
});

test.describe('Unsigned sold jobs', () => {
  const openUnsigned = async (page, opts = {}) => {
    const f = await openRegister(page, opts);
    await page.getByRole('button', { name: /Unsigned Sold Jobs/ }).click();
    await expect(page.getByText('Total outstanding')).toBeVisible();
    return f;
  };

  test('renders the four outstanding KPIs', async ({ page }) => {
    const f = await openUnsigned(page);
    await expect(page.getByText('Total outstanding')).toBeVisible();
    await expect(page.getByText('Critical (14+ days)')).toBeVisible();
    await expect(page.getByText('Value at risk')).toBeVisible();
    await expect(page.getByText('Avg days outstanding')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('lists the jobs still missing a signature', async ({ page }) => {
    const f = await openUnsigned(page);
    const table = page.getByRole('table');
    await expect(table.getByText('Q1003')).toBeVisible();
    await expect(table.getByText('Cara Chen')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('renders the unsigned table columns', async ({ page }) => {
    const f = await openUnsigned(page);
    const table = page.getByRole('table');
    for (const heading of ['Quote #', 'Customer', 'Renovation', 'Region', 'Total', 'Urgency', 'Missing']) {
      await expect(table.getByRole('columnheader', { name: heading })).toBeVisible();
    }
    expect(f.errors).toEqual([]);
  });

  test('lists every missing signature requirement', async ({ page }) => {
    const f = await openUnsigned(page);
    const row = page.getByRole('table').locator('tbody tr').filter({ hasText: 'Q1003' });
    await expect(row.getByText('Customer signature')).toBeVisible();
    await expect(row.getByText('Rep signature')).toBeVisible();
    await expect(row.getByText('Signed PDF')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('shows a celebratory empty state when nothing is outstanding', async ({ page }) => {
    const f = await openRegister(page, { quotes: [signedBoth] });
    await page.getByRole('button', { name: /Unsigned Sold Jobs/ }).click();
    await expect(page.getByText('All sold jobs have signed contracts!')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('the search narrows the outstanding list', async ({ page }) => {
    const f = await openUnsigned(page);
    await page.getByPlaceholder('Search by customer, quote #, or rep...').fill('Cara');
    await expect(page.getByRole('table').getByText('Q1003')).toBeVisible();
    await expect(page.getByRole('table').getByText('Q1002')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('sorts the outstanding list oldest first by default', async ({ page }) => {
    const f = await openUnsigned(page);
    const numbers = await page
      .getByRole('table')
      .locator('tbody tr td:first-child')
      .allTextContents();
    expect(numbers.indexOf('Q1002')).toBeLessThan(numbers.indexOf('Q1003'));
    expect(f.errors).toEqual([]);
  });
});

test.describe('Admin override — mark as signed', () => {
  const openOverride = async (page) => {
    const f = await openRegister(page);
    await page.getByRole('button', { name: /Unsigned Sold Jobs/ }).click();
    const row = page.getByRole('table').locator('tbody tr').filter({ hasText: 'Q1003' });
    await row.getByRole('button', { name: 'Mark Signed' }).click();
    await expect(page.getByRole('dialog').getByText('Mark Contract as Signed')).toBeVisible();
    return f;
  };

  test('an admin can open the override dialog', async ({ page }) => {
    const f = await openOverride(page);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByPlaceholder('e.g. Signed copy received offline')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Mark as Signed' })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('cancelling the override writes nothing', async ({ page }) => {
    const f = await openOverride(page);
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(f.writes.filter((w) => w.entity === 'Quote' && w.method === 'PUT')).toEqual([]);
    expect(f.writes.filter((w) => w.entity === 'SignedContractUploadLog')).toEqual([]);
    expect(f.errors).toEqual([]);
  });

  test('confirming the override signs the quote and records an audit entry', async ({ page }) => {
    const f = await openOverride(page);
    await page.getByRole('dialog').getByPlaceholder('e.g. Signed copy received offline').fill('Signed copy received offline');
    await page.getByRole('dialog').getByRole('button', { name: 'Mark as Signed' }).click();
    const quoteWrite = await f.waitForWrite(
      (w) => w.entity === 'Quote' && w.method === 'PUT' && w.suffix === 'un1'
    );
    expect(quoteWrite.body.customer_signature).toBe('ADMIN_OVERRIDE');
    await f.waitForWrite((w) => w.entity === 'SignedContractUploadLog' && w.method === 'POST');
    expect(f.errors).toEqual([]);
  });

  test('a non-admin cannot override a contract', async ({ page }) => {
    const f = await openRegister(page, { user: rep });
    await page.getByRole('button', { name: /Unsigned Sold Jobs/ }).click();
    await expect(page.getByRole('button', { name: 'Mark Signed' })).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Signed contracts — rep scoping', () => {
  test('a sales rep only queries their own sold quotes', async ({ page }) => {
    const f = await openRegister(page, { user: rep });
    const scoped = f.reads.filter((r) => r.entity === 'Quote' && r.q?.sales_rep_email);
    expect(scoped.length).toBeGreaterThan(0);
    expect(scoped.every((r) => r.q.sales_rep_email === rep.email)).toBe(true);
    expect(f.errors).toEqual([]);
  });
});