import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Role-based permissions & restricted access (Phase 2 area 6).
 *
 * Fully mocked. Asserts the two layers of access control the app enforces in
 * the browser: the Layout sidebar whitelist (which routes each role may even
 * see) and the SalesDashboard tab gate (which workspaces each role may open).
 * No production record is read.
 */

const admin = { id: 'a1', email: 'admin@example.invalid', full_name: 'Admin User', role: 'admin', passcode_verified: true, region: 'Ontario' };
const rep = { id: 'u1', email: 'rep@example.invalid', full_name: 'Rep User', role: 'user', passcode_verified: true, region: 'Ontario' };
const contractor = { id: 'c1', email: 'pat@example.invalid', full_name: 'Pat Contractor', role: 'contractor', passcode_verified: true, region: 'Ontario' };

test.describe('Layout sidebar — role-gated routes', () => {
  test('admin sees Users and Database Backup; a contractor does not', async ({ page }) => {
    await mockApp(page, { user: admin });
    await page.goto('/sales?app_id=69ebcaa8425be0da00726f40&access_token=fixture&app_base_url=http://127.0.0.1:4174');
    await expect(page.locator('a[href="/users"]')).toBeVisible();
    await expect(page.locator('a[href="/database-backup"]')).toBeVisible();
    await expect(page.locator('a[href="/contractor-dashboard"]')).toHaveCount(0);
  });

  test('contractor sees My Work only — no Users, no Sales, no Database Backup', async ({ page }) => {
    await mockApp(page, { user: contractor });
    await page.goto('/contractor-dashboard?app_id=69ebcaa8425be0da00726f40&access_token=fixture&app_base_url=http://127.0.0.1:4174');
    await expect(page.locator('a[href="/contractor-dashboard"]')).toBeVisible();
    await expect(page.locator('a[href="/users"]')).toHaveCount(0);
    await expect(page.locator('a[href="/database-backup"]')).toHaveCount(0);
    await expect(page.locator('a[href="/sales"]')).toHaveCount(0);
  });

  test('sales rep sees Sales and Quotes but not the admin Users route', async ({ page }) => {
    await mockApp(page, { user: rep });
    await page.goto('/sales?app_id=69ebcaa8425be0da00726f40&access_token=fixture&app_base_url=http://127.0.0.1:4174');
    await expect(page.locator('a[href="/sales"]')).toBeVisible();
    await expect(page.locator('a[href="/quotes"]')).toBeVisible();
    await expect(page.locator('a[href="/users"]')).toHaveCount(0);
    await expect(page.locator('a[href="/contractor-dashboard"]')).toHaveCount(0);
  });
});

test.describe('SalesDashboard tab gate — role-gated workspaces', () => {
  test('admin gets Win / Loss and Lead Performance, never My Commission', async ({ page }) => {
    await mockApp(page, { user: admin });
    await page.goto('/sales?app_id=69ebcaa8425be0da00726f40&access_token=fixture&app_base_url=http://127.0.0.1:4174');
    await expect(page.getByRole('button', { name: 'Win / Loss' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lead Performance' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'My Commission' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Manager Overview' })).toBeVisible();
  });

  test('sales rep gets My Commission, never Win / Loss or Lead Performance', async ({ page }) => {
    await mockApp(page, { user: rep });
    await page.goto('/sales?app_id=69ebcaa8425be0da00726f40&access_token=fixture&app_base_url=http://127.0.0.1:4174');
    await expect(page.getByRole('button', { name: 'My Commission' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Win / Loss' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Lead Performance' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Manager Overview' })).toHaveCount(0);
  });
});