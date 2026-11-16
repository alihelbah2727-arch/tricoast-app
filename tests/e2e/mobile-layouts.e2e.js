import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Mobile shell — the bottom tab bar (Batch M1).
 *
 * Grounded in src/components/MobileTabBar.jsx:
 *  - Four tabs: Dashboard (/), Quotes (/quotes + /quote*), Leads (/leads),
 *    Profile (/profile), each labelled from the i18n table.
 *  - The bar is `md:hidden` and `fixed bottom-0` with safe-area padding, so it
 *    must exist on a phone viewport and be absent on a desktop one.
 *  - The tab owning the current route carries aria-current="page".
 *  - Tapping a tab restores the last route saved under that tab in the
 *    "mobileTabStack" localStorage entry, else the tab root.
 *  - Tapping the tab you are already on resets it to the tab root.
 *
 * There was no viewport-driven coverage before this file, so every assertion
 * here is new ground: no desktop spec changes size.
 *
 * Fully mocked — no production record is read or written.
 */

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

const ADMIN = { id: 'mb-admin', email: 'admin@example.invalid', full_name: 'Mobile Admin', role: 'admin', passcode_verified: true, region: 'Ontario', first_sign_in_date: '2026-01-01' };

const quote = (id) => ({
  id,
  quote_number: 'TC-MB-' + id,
  customer_name: 'Mobile Customer ' + id,
  sales_rep_name: 'Jordan Rep',
  renovation_type: '3PC Bathroom',
  status: 'New',
  is_active: true,
  is_deleted: false,
  region: 'Ontario',
  subtotal: 0,
  total: 0,
  created_date: '2026-10-01T01:00:00Z',
  updated_date: '2026-10-01T01:00:00Z',
});

const lead = (id) => ({
  id,
  lead_number: '9' + id,
  customer_name: 'Mobile Lead ' + id,
  email: 'lead@example.invalid',
  phone: '4165550000',
  status: 'New',
  lead_type: 'Bathroom',
  renovation_type: '3PC Bathroom',
  region: 'Ontario',
  store_number: '7001',
  assigned_to_email: 'rep@example.invalid',
  date_lead_captured: '2026-10-01',
  created_date: '2026-10-01T01:00:00Z',
  updated_date: '2026-10-01T01:00:00Z',
});

async function openPhone(page, path = '/', overrides = {}) {
  await page.setViewportSize(PHONE);
  const app = await mockApp(page, {
    user: ADMIN,
    quotes: [quote('q1'), quote('q2')],
    leads: [lead('l1')],
    ...overrides,
  });
  await app.open(path);
  return app;
}

const tabBar = (page) => page.locator('nav.md\\:hidden').first();

test.describe('mobile bottom tab bar', () => {
  test('is absent on a desktop viewport', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    const app = await mockApp(page, { user: ADMIN, quotes: [quote('q1')] });
    await app.open('/');
    await expect(tabBar(page)).toBeHidden();
  });

  test('appears on a phone viewport with the four primary tabs', async ({ page }) => {
    await openPhone(page);
    await expect(tabBar(page)).toBeVisible();
    for (const label of ['Dashboard', 'Quotes', 'Leads', 'Profile']) {
      await expect(tabBar(page).getByText(label, { exact: true })).toBeVisible();
    }
  });

  test('is pinned to the bottom of the phone screen', async ({ page }) => {
    await openPhone(page);
    const box = await tabBar(page).boundingBox();
    expect(box.width).toBe(PHONE.width);
    expect(Math.round(box.y + box.height)).toBe(PHONE.height);
    const position = await tabBar(page).evaluate((el) => getComputedStyle(el).position);
    expect(position).toBe('fixed');
  });

  test('marks Dashboard as the current tab on the dashboard route', async ({ page }) => {
    await openPhone(page);
    await expect(tabBar(page).getByRole('button', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    await expect(tabBar(page).getByRole('button', { name: 'Quotes' })).not.toHaveAttribute('aria-current', 'page');
  });

  test('marks Quotes as the current tab on the quotes list', async ({ page }) => {
    await openPhone(page, '/quotes');
    await expect(tabBar(page).getByRole('button', { name: 'Quotes' })).toHaveAttribute('aria-current', 'page');
  });

  test('marks Quotes as current while editing a single quote', async ({ page }) => {
    await openPhone(page, '/quote/q1');
    await expect(tabBar(page).getByRole('button', { name: 'Quotes' })).toHaveAttribute('aria-current', 'page');
  });

  test('marks Leads as the current tab on the leads list', async ({ page }) => {
    await openPhone(page, '/leads');
    await expect(tabBar(page).getByRole('button', { name: 'Leads' })).toHaveAttribute('aria-current', 'page');
  });

  test('navigates to the quotes list when the Quotes tab is tapped', async ({ page }) => {
    await openPhone(page);
    await tabBar(page).getByRole('button', { name: 'Quotes' }).click();
    await expect(page).toHaveURL(/\/quotes/);
    await expect(tabBar(page).getByRole('button', { name: 'Quotes' })).toHaveAttribute('aria-current', 'page');
  });

  test('navigates to the leads list when the Leads tab is tapped', async ({ page }) => {
    await openPhone(page);
    await tabBar(page).getByRole('button', { name: 'Leads' }).click();
    await expect(page).toHaveURL(/\/leads/);
  });

  test('navigates to the profile when the Profile tab is tapped', async ({ page }) => {
    await openPhone(page);
    await tabBar(page).getByRole('button', { name: 'Profile' }).click();
    await expect(page).toHaveURL(/\/profile/);
  });

  test('remembers the route visited inside a tab', async ({ page }) => {
    await openPhone(page, '/leads');
    const stack = await page.evaluate(() => localStorage.getItem('mobileTabStack'));
    expect(stack).toBeTruthy();
    expect(JSON.parse(stack)['/leads']).toBe('/leads');
  });

  test('restores the nested route saved under a tab', async ({ page }) => {
    await openPhone(page, '/');
    await page.evaluate(() => {
      localStorage.setItem('mobileTabStack', JSON.stringify({ '/quotes': '/quote/q2' }));
    });
    await tabBar(page).getByRole('button', { name: 'Quotes' }).click();
    await expect(page).toHaveURL(/\/quote\/q2/);
  });

  test('tapping the active tab resets it to the tab root', async ({ page }) => {
    await openPhone(page, '/quote/q2');
    await page.evaluate(() => {
      localStorage.setItem('mobileTabStack', JSON.stringify({ '/quotes': '/quote/q2' }));
    });
    await tabBar(page).getByRole('button', { name: 'Quotes' }).click();
    await expect(page).toHaveURL(/\/quotes$/);
  });

  test('keeps the bar visible after moving between tabs', async ({ page }) => {
    await openPhone(page);
    await tabBar(page).getByRole('button', { name: 'Leads' }).click();
    await expect(page).toHaveURL(/\/leads/);
    await expect(tabBar(page)).toBeVisible();
    await expect(tabBar(page).getByRole('button')).toHaveCount(4);
  });

  test('survives an unreadable tab stack instead of breaking navigation', async ({ page }) => {
    await openPhone(page, '/');
    await page.evaluate(() => localStorage.setItem('mobileTabStack', 'not-json'));
    await tabBar(page).getByRole('button', { name: 'Leads' }).click();
    await expect(page).toHaveURL(/\/leads/);
  });
});