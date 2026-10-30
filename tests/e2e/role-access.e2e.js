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
  test('admin sees the Admin group (Users, Database Backup); a contractor does not', async ({ page }) => {
    await mockApp(page, { user: admin });
    await page.goto('/sales?app_id=69ebcaa8425be0da00726f40&access_token=fixture&app_base_url=http://127.0.0.1:4174');
    const nav = page.locator('header nav').first();
    // Admin retains the Sales link and the admin-only Admin dropdown trigger.
    await expect(nav.getByRole('button', { name: 'Sales', exact: true })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Admin', exact: true })).toBeVisible();
    // Contractor-only My Work is absent for admin.
    await expect(nav.getByRole('button', { name: 'My Work', exact: true })).toHaveCount(0);
    // Open the Admin dropdown (collapsible menu) and confirm the gated items render.
    await nav.getByRole('button', { name: 'Admin', exact: true }).click();
    const adminMenu = page.locator('div.w-52');
    await expect(adminMenu.getByRole('button', { name: 'Users', exact: true })).toBeVisible();
    await expect(adminMenu.getByRole('button', { name: 'Database Backup', exact: true })).toBeVisible();
  });

  test('contractor sees My Work only — no Users, no Sales, no Database Backup', async ({ page }) => {
    await mockApp(page, { user: contractor });
    await page.goto('/contractor-dashboard?app_id=69ebcaa8425be0da00726f40&access_token=fixture&app_base_url=http://127.0.0.1:4174');
    const nav = page.locator('header nav').first();
    await expect(nav.getByRole('button', { name: 'My Work', exact: true })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'Sales', exact: true })).toHaveCount(0);
    await expect(nav.getByRole('button', { name: 'Admin', exact: true })).toHaveCount(0);
  });

  test('sales rep sees Sales but not the admin Users route or contractor My Work', async ({ page }) => {
    await mockApp(page, { user: rep });
    await page.goto('/sales?app_id=69ebcaa8425be0da00726f40&access_token=fixture&app_base_url=http://127.0.0.1:4174');
    const nav = page.locator('header nav').first();
    await expect(nav.getByRole('button', { name: 'Sales', exact: true })).toBeVisible();
    await expect(nav.getByRole('button', { name: 'My Work', exact: true })).toHaveCount(0);
    await expect(nav.getByRole('button', { name: 'Admin', exact: true })).toHaveCount(0);
  });
});

test.describe('SalesDashboard tab gate — role-gated workspaces', () => {
  test('admin gets Win / Loss and Lead Performance, never My Commission', async ({ page }) => {
    await mockApp(page, { user: admin });
    await page.goto('/sales?app_id=69ebcaa8425be0da00726f40&access_token=fixture&app_base_url=http://127.0.0.1:4174');
    // The secondary tabs are scoped to the record type: lead-scope tabs
    // (Win / Loss, Lead Performance) only render once the Lead toggle is picked.
    await page.getByRole('button', { name: 'Lead', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Win / Loss' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lead Performance' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'My Commission' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Manager Overview' })).toBeVisible();
  });

  test('sales rep gets My Commission, never Win / Loss or Lead Performance', async ({ page }) => {
    await mockApp(page, { user: rep });
    await page.goto('/sales?app_id=69ebcaa8425be0da00726f40&access_token=fixture&app_base_url=http://127.0.0.1:4174');
    // Lead-scope tabs are absent for a rep even after switching to Lead scope.
    await page.getByRole('button', { name: 'Lead', exact: true }).click();
    await expect(page.getByRole('button', { name: 'My Commission' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Win / Loss' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Lead Performance' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Manager Overview' })).toHaveCount(0);
  });
});