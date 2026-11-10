import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';
import { makeUser, resetIds } from './lib/fixtures.mjs';

/**
 * HR Portal — the hub cards, the headcount/compliance stats, who is on leave and
 * the compliance centre's credential triage.
 *
 * Grounded in:
 *  - src/pages/HRPortal.jsx: five module cards, three onboarding actions and the
 *    signature builder that swaps in <SignatureEditor /> on "Open Builder".
 *  - src/components/hr/HRStatsPanel.jsx: active employees (status Active), active
 *    installers (is_active && !is_restricted), active subcontractors (is_active
 *    !== false && no parent), restricted installers, and credentials expiring
 *    within 30 days.
 *  - src/components/hr/WhoIsOutWidget.jsx: active leave under "Currently Out"
 *    with an "N on leave" pill, upcoming leave under "Upcoming", and the
 *    "Everyone is available" line when there is none.
 *  - src/pages/hr/CompliancePage.jsx + HRCompliancePanel.jsx: the three status
 *    tiles double as filters, and search spans owner name and credential type.
 *
 * Every date is built relative to "today" so the suite never depends on the day
 * it runs.
 */

const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};

const employees = () => [
  { id: 'emp1', full_name: 'Ada Admin', name: 'Ada Admin', status: 'Active', department: 'Office' },
  { id: 'emp2', full_name: 'Bo Builder', name: 'Bo Builder', status: 'Active', department: 'Office' },
  { id: 'emp3', full_name: 'Nia Newhire', name: 'Nia Newhire', status: 'Pending Onboarding', department: 'Sales' },
];

const installers = () => [
  { id: 'inst-a', vendor_id: 'vend-1', name: 'Installer Alpha', is_active: true, is_restricted: false, region: 'Ontario' },
  { id: 'inst-b', vendor_id: 'vend-1', name: 'Installer Beta', is_active: true, is_restricted: true, region: 'Ontario' },
  { id: 'inst-c', vendor_id: 'vend-1', name: 'Installer Gamma', is_active: false, is_restricted: false, region: 'Ontario' },
];

const subcontractors = () => [
  { id: 'sub-a', name: 'Sub Root', is_active: true },
  { id: 'sub-b', name: 'Sub Child', is_active: true, parent_subcontractor_id: 'sub-a' },
  { id: 'sub-c', name: 'Sub Off', is_active: false },
];

const credentials = () => [
  { id: 'cred-exp', owner_id: 'inst-a', owner_type: 'installer', credential_type: 'WSIB', expiry_date: day(-5) },
  { id: 'cred-soon', owner_id: 'inst-a', owner_type: 'installer', credential_type: 'Liability Insurance', expiry_date: day(10) },
  { id: 'cred-ok', owner_id: 'vend-1', owner_type: 'vendor', credential_type: 'Trade Licence', expiry_date: day(400) },
];

const timeOff = () => [
  { id: 'to-1', employee_name: 'Pat Present', leave_type: 'Vacation', start_date: day(-1), end_date: day(2), status: 'Approved' },
  { id: 'to-2', employee_name: 'Sam Soon', leave_type: 'Sick', start_date: day(9), end_date: day(12), status: 'Approved' },
  { id: 'to-3', employee_name: 'Gone Away', leave_type: 'Vacation', start_date: day(-3), end_date: day(1), status: 'Cancelled' },
];

async function openPortal(page, overrides = {}) {
  const app = await mockApp(page, {
    user: makeUser({ role: 'admin', full_name: 'Admin User', email: 'admin@example.invalid' }),
    db: {
      Employee: employees(),
      Installer: installers(),
      Subcontractor: subcontractors(),
      Vendor: [{ id: 'vend-1', name: 'Vendor Victor', is_active: true, region: 'Ontario' }],
      VendorCredential: credentials(),
      TimeOffRecord: timeOff(),
    },
    ...overrides,
  });
  await app.open('/hr');
  await expect(page.getByRole('heading', { name: 'HR Portal', level: 1 })).toBeVisible();
  return app;
}

const statCard = (page, label) => page.getByText(label, { exact: true }).locator('xpath=..');

test.beforeEach(() => resetIds());

test.describe('HR portal — hub', () => {
  test('renders the portal heading and its remit', async ({ page }) => {
    await openPortal(page);
    await expect(page.getByText('Manage employee records, contractor assignments, and compliance across all regions.')).toBeVisible();
  });

  test('offers all five HR modules', async ({ page }) => {
    await openPortal(page);
    for (const title of ['Internal Staff Directory', 'Subcontractors', 'Compliance Center', 'Legal', 'Docs']) {
      await expect(page.getByRole('heading', { name: title, level: 3 })).toBeVisible();
    }
  });

  test('offers the three onboarding routes', async ({ page }) => {
    await openPortal(page);
    for (const title of ['Onboard Office Staff', 'Onboard Sales Consultant', 'Onboard Subcontractor']) {
      await expect(page.getByRole('heading', { name: title, level: 3 })).toBeVisible();
    }
  });

  test('the compliance card opens the compliance centre', async ({ page }) => {
    await openPortal(page);
    await page.getByRole('heading', { name: 'Compliance Center', level: 3 }).click();
    await expect(page.getByRole('heading', { name: 'Compliance Center', level: 1 })).toBeVisible();
  });

  test('the signature builder opens in place', async ({ page }) => {
    await openPortal(page);
    await expect(page.getByText('Brand Email Signature Builder')).toBeVisible();
    await page.getByRole('button', { name: /Open Builder/ }).click();
    await expect(page.getByRole('button', { name: /Save My Signature/ })).toBeVisible();
  });
});

test.describe('HR portal — headcount and compliance stats', () => {
  test('counts active employees', async ({ page }) => {
    await openPortal(page);
    await expect(statCard(page, 'Active Employees')).toContainText('2');
  });

  test('counts only active, unrestricted installers', async ({ page }) => {
    await openPortal(page);
    await expect(statCard(page, 'Active Installers')).toContainText('1');
  });

  test('counts root subcontractors only', async ({ page }) => {
    await openPortal(page);
    await expect(statCard(page, 'Active Subcontractors')).toContainText('1');
  });

  test('counts restricted installers', async ({ page }) => {
    await openPortal(page);
    await expect(statCard(page, 'Restricted Installers')).toContainText('1');
  });

  test('counts credentials expiring within 30 days', async ({ page }) => {
    await openPortal(page);
    await expect(statCard(page, 'Credentials Expiring (30d)')).toContainText('1');
  });
});

test.describe('HR portal — who is out', () => {
  test('shows who is on leave right now', async ({ page }) => {
    await openPortal(page);
    await expect(page.getByText(/Who.s Out/)).toBeVisible();
    await expect(page.getByText('Currently Out')).toBeVisible();
    await expect(page.getByText('Pat Present')).toBeVisible();
    await expect(page.getByText('1 on leave')).toBeVisible();
  });

  test('lists upcoming leave', async ({ page }) => {
    await openPortal(page);
    await expect(page.getByText('Upcoming')).toBeVisible();
    await expect(page.getByText('Sam Soon')).toBeVisible();
  });

  test('a cancelled leave request is never shown', async ({ page }) => {
    await openPortal(page);
    await expect(page.getByText('Gone Away')).toHaveCount(0);
  });

  test('the all-clear shows when nobody is away', async ({ page }) => {
    await openPortal(page, { db: { Employee: employees(), Installer: installers(), Subcontractor: subcontractors(), Vendor: [], VendorCredential: [], TimeOffRecord: [] } });
    await expect(page.getByText('Everyone is available — no active or upcoming leave.')).toBeVisible();
  });
});

test.describe('HR portal — compliance centre', () => {
  const openCompliance = async (page, overrides) => {
    const app = await openPortal(page, overrides);
    await app.open('/hr/compliance');
    await expect(page.getByRole('heading', { name: 'Compliance Center', level: 1 })).toBeVisible();
    return app;
  };

  test('summarises expired, expiring and valid credentials', async ({ page }) => {
    await openCompliance(page);
    await expect(page.getByRole('button', { name: /1\s*Expired/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /1\s*Expiring \(30d\)/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /1\s*Valid/ })).toBeVisible();
  });

  test('the Expired tile filters the list to expired credentials', async ({ page }) => {
    await openCompliance(page);
    await page.getByRole('button', { name: /Expired/ }).click();
    await expect(page.getByText('Installer Alpha').first()).toBeVisible();
    await expect(page.getByText('Vendor Victor')).toHaveCount(0);
  });

  test('searching for nothing shows the empty state', async ({ page }) => {
    await openCompliance(page);
    await page.getByPlaceholder('Search by name or credential type...').fill('zzz');
    await expect(page.getByText('No credentials found.')).toBeVisible();
  });
});