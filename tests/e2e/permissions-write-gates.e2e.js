import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Permissions — page gates and admin-only maintenance controls (Batch P10).
 *
 * Batch 6 (permissions-deep) covered in-page row actions on Leads and Approvals.
 * This batch covers a different layer:
 *
 *  - /lead-automation is hard-gated to admin + data_admin: any other role gets
 *    the "You do not have access to this page." panel and no automation tabs
 *    (src/pages/LeadAutomation.jsx).
 *  - /purchasing renders for every purchasing-facing role, but the one-off
 *    "Link add-on POs" backfill button is wrapped in {user?.role === 'admin'}
 *    (src/components/purchasing/tree/PurchasingTreeHub.jsx), so only an admin
 *    can trigger that write.
 *
 * Fully mocked; no production record is read or written.
 */

const ADMIN_ONLY_ROLES = [
  'user',
  'sales_manager',
  'finance',
  'scheduling',
  'po_orderer',
  'project_manager',
  'contract_admin',
  'hr',
  'subcontractor',
];

const makeUser = (role) => ({
  id: 'u-' + role,
  email: role + '@example.invalid',
  full_name: role + ' User',
  role,
  region: 'Ontario',
});

test.describe('Lead Automation — role gate', () => {
  test('an admin reaches the automation tabs', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser('admin'), stores: [], users: [] });
    await f.open('/lead-automation');

    await expect(page.getByRole('heading', { name: 'Lead Automation' })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Routing Rules/ })).toBeVisible();
    await expect(page.getByText('You do not have access to this page.')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('a data_admin reaches the automation tabs', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser('data_admin'), stores: [], users: [] });
    await f.open('/lead-automation');

    await expect(page.getByRole('tab', { name: /Routing Rules/ })).toBeVisible();
    await expect(page.getByText('You do not have access to this page.')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  for (const role of ADMIN_ONLY_ROLES) {
    test(`a ${role} is refused access`, async ({ page }) => {
      const f = await mockApp(page, { user: makeUser(role), stores: [], users: [] });
      await f.open('/lead-automation');

      await expect(page.getByText('You do not have access to this page.')).toBeVisible();
      await expect(page.getByRole('tablist')).toHaveCount(0);
      // Nothing is fetched or written for a refused page visit.
      expect(f.writes).toEqual([]);
      expect(f.errors).toEqual([]);
    });
  }
});

test.describe('Purchasing hub — admin-only maintenance action', () => {
  const openPurchasing = async (page, role) => {
    const f = await mockApp(page, { user: makeUser(role), quotes: [], materialOrders: [] });
    await f.open('/purchasing');
    await expect(page.getByText('Materials · POs · Delivery')).toBeVisible();
    return f;
  };

  test('an admin sees the Link add-on POs backfill', async ({ page }) => {
    const f = await openPurchasing(page, 'admin');
    await expect(page.getByRole('button', { name: /Link add-on POs/ })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('a po_orderer does not see it', async ({ page }) => {
    const f = await openPurchasing(page, 'po_orderer');
    await expect(page.getByRole('button', { name: /Link add-on POs/ })).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('a contract_admin does not see it', async ({ page }) => {
    const f = await openPurchasing(page, 'contract_admin');
    await expect(page.getByRole('button', { name: /Link add-on POs/ })).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('a finance user does not see it', async ({ page }) => {
    const f = await openPurchasing(page, 'finance');
    await expect(page.getByRole('button', { name: /Link add-on POs/ })).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('a po_orderer still gets the hub view toggles', async ({ page }) => {
    const f = await openPurchasing(page, 'po_orderer');

    await expect(page.getByRole('button', { name: /^Active \(/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^P1 Verified \(/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Archived \(/ })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('a po_orderer can open the Hub Manual', async ({ page }) => {
    const f = await openPurchasing(page, 'po_orderer');

    await page.getByRole('button', { name: /Hub Manual/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});