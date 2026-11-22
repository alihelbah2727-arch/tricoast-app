import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';
import { ROLES } from './lib/fixtures.mjs';

/**
 * Contract Value Lock panel on the Quote Builder (Contracts regression).
 *
 * The agreed value is frozen on the first Sold / signed event; after that the
 * panel must always show the frozen original beside the revised value, never a
 * silently recalculated total. These tests pin the visible states (locked,
 * awaiting review, not yet locked) and role gating of the admin actions.
 *
 * Fully mocked against the real build; no production record is read or written.
 */

const ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';

const quote = (extra = {}) => ({
  id: ID,
  customer_name: 'Alice Fixture',
  customer_email: 'alice@example.invalid',
  customer_phone: '4165550100',
  quote_number: 'TC-LOCK-1',
  renovation_type: '3PC Bathroom',
  status: 'Sold',
  is_active: true,
  region: 'Ontario',
  sales_rep_name: 'Jordan Rep',
  sales_rep_email: 'rep@example.invalid',
  store_number: '7001',
  quote_date: '2026-10-01',
  sold_date: '2026-10-05',
  tax_rate: 13,
  subtotal: 5752.21,
  tax_amount: 747.79,
  total: 6500,
  created_date: '2026-10-01T01:00:00Z',
  updated_date: '2026-10-05T01:00:00Z',
  ...extra,
});

const lock = (extra = {}) => ({
  id: 'lock-1',
  quote_id: ID,
  quote_number: 'TC-LOCK-1',
  customer_name: 'Alice Fixture',
  status_at_lock: 'Sold',
  locked_at: '2026-10-05T14:00:00Z',
  locked_by: 'admin@example.invalid',
  locked_by_name: 'Admin User',
  locked_trigger: 'sold',
  original: { subtotal: 5752.21, tax_amount: 747.79, total: 6500 },
  reconciliation_status: 'matched',
  recalculated_total: 6500,
  approved_changes_amount: 0,
  credits_amount: 0,
  revised_value: 6500,
  corrections: [],
  ...extra,
});

const lockDb = (rows) => ({ db: { ContractValueLock: rows } });

test.describe('Contract Value Lock — locked contract', () => {
  test('shows the frozen original value and who froze it', async ({ page }) => {
    const f = await mockApp(page, {
      user: ROLES.admin(),
      quotes: [quote()],
      ...lockDb([lock()]),
    });
    await f.open('/quote/' + ID);

    await expect(page.getByText('Contract Value Locked', { exact: true })).toBeVisible();
    await expect(page.getByText('Original contract value', { exact: true })).toBeVisible();
    await expect(page.getByText(/6,500\.00/).first()).toBeVisible();
    await expect(page.getByText(/Frozen when the job was marked Sold/, { exact: false })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('a value that disagrees with the recorded scope is flagged Needs review', async ({ page }) => {
    const f = await mockApp(page, {
      user: ROLES.admin(),
      quotes: [quote()],
      ...lockDb([lock({ reconciliation_status: 'mismatch_review', mismatch_amount: 250 })]),
    });
    await f.open('/quote/' + ID);

    await expect(page.getByText('Needs review', { exact: true })).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});

test.describe('Contract Value Lock — not yet locked', () => {
  test('an admin can lock the value and the request is sent', async ({ page }) => {
    const f = await mockApp(page, {
      user: ROLES.admin(),
      quotes: [quote()],
      ...lockDb([]),
    });
    await f.open('/quote/' + ID);

    await expect(page.getByText('Contract Value Lock', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Lock now' }).click();

    const write = await f.waitForWrite((w) => w.fn === 'lockContractValue');
    expect(write.body.quote_id).toBe(ID);
    expect(f.errors).toEqual([]);
  });

  test('an admin sees the reconcile action for legacy contracts', async ({ page }) => {
    const f = await mockApp(page, {
      user: ROLES.admin(),
      quotes: [quote()],
      ...lockDb([]),
    });
    await f.open('/quote/' + ID);

    await expect(page.getByRole('button', { name: 'Reconcile existing contracts' })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('a sales rep sees the lock state but cannot lock the value', async ({ page }) => {
    const f = await mockApp(page, {
      user: ROLES.salesRep(),
      quotes: [quote()],
      ...lockDb([]),
    });
    await f.open('/quote/' + ID);

    await expect(page.getByText('Contract Value Lock', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lock now' })).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
});