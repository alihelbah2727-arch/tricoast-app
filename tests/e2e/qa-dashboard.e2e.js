import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';
import { makeUser, resetIds } from './lib/fixtures.mjs';

/**
 * QA Dashboard — the shell (environment banner, tabs, admin-only settings), the
 * overview KPIs, and each queue's list + empty state.
 *
 * Grounded in:
 *  - src/pages/QADashboard.jsx: six tabs, the "Testing <env> · Release <r> · App
 *    v<v>" banner (read from QASettings, defaulting to Staging), a Settings
 *    button gated on admin / data_admin, and a Refresh that re-invokes
 *    getQAOverview.
 *  - QAOverviewTab: the eight metric cards and their hints, the automated vs
 *    manual summaries ("9/10 passed · 90% · 1 failed"), the bug lifecycle grid,
 *    the open-bug list and its "Nothing open" empty state.
 *  - QATestManagerTab / QABugTrackerTab: paginated filter() reads (page shape),
 *    the "New test case" / "Report bug" dialogs and their empty states.
 *  - QARegressionTab / QAReleasesTab: the manual import panel and the release
 *    gate's sign-off note.
 */

const ADMIN = makeUser({ role: 'admin', full_name: 'Admin User', email: 'admin@example.invalid', id: 'adm1' });
const CONSULTANT = makeUser({ role: 'user', full_name: 'Jordan Rep', email: 'rep@example.invalid', id: 'rep1' });

const overview = (o = {}) => ({
  tests: { total: 12, ready: 10, draft: 2, passed: 10, failed: 1, blocked: 1, pass_rate: 83 },
  bugs: {
    open: 5, total: 9, critical: 1, high: 2, medium: 1, low: 1,
    staging: 4, production: 1, triaged: 2, in_progress: 1, ready_for_retest: 1,
    reopened: 1, resolved: 2, closed: 2, blocked: 0, reopened_ever: 3,
  },
  regression: {
    playwright: { total: 10, passed: 9, failed: 1, pass_rate: 90 },
    vitest: { total: 4, passed: 4, failed: 0, pass_rate: 100 },
  },
  manual: { total: 4, passed: 3, failed: 1, pass_rate: 75 },
  open_bug_list: [
    { id: 'bug1', bug_id: 'BUG-001', title: 'Save button stuck on quotes', severity: 'Critical', status: 'Open', environment: 'Staging', module: 'Quote Builder' },
    { id: 'bug2', bug_id: 'BUG-002', title: 'PO total rounding', severity: 'High', status: 'In Progress', environment: 'Production', module: 'Purchasing' },
  ],
  ...o,
});

const testCases = () => [
  { id: 'tc1', test_id: 'TC-001', title: 'Login works for an invited user', status: 'Ready', priority: 'Critical', environment: 'Staging', test_type: 'Manual', module: 'Users & Roles', archived: false },
  { id: 'tc2', test_id: 'TC-002', title: 'Quote total recalculates on save', status: 'Passed', priority: 'High', environment: 'Staging', test_type: 'Automated', module: 'Quote Builder', archived: false },
];

const bugs = () => [
  { id: 'bug1', bug_id: 'BUG-001', title: 'Save button stuck on quotes', status: 'Open', severity: 'Critical', environment: 'Staging', module: 'Quote Builder', is_deleted: false },
  { id: 'bug2', bug_id: 'BUG-002', title: 'PO total rounding', status: 'In Progress', severity: 'High', environment: 'Production', module: 'Purchasing', is_deleted: false },
];

// The header row holds the environment picker, Refresh and the admin Settings
// button; scoping to it keeps the sidebar's own controls out of the assertion.
const qaHeader = (page) =>
  page.getByRole('heading', { name: 'QA Dashboard', level: 1 }).locator('xpath=../..');

async function openQA(page, user = ADMIN, overrides = {}) {
  const app = await mockApp(page, {
    user,
    qaOverview: overview(),
    db: {
      QASettings: [{ id: 'qs1', release: '2026.11', app_version: '1.4.2', default_environment: 'Staging', modules: [], it_manager_emails: [] }],
      QATestCase: testCases(),
      QABug: bugs(),
    },
    ...overrides,
  });
  await app.open('/qa');
  await expect(page.getByRole('heading', { name: 'QA Dashboard', level: 1 })).toBeVisible();
  return app;
}

test.beforeEach(() => resetIds());

test.describe('QA dashboard — shell', () => {
  test('states what the dashboard covers', async ({ page }) => {
    await openQA(page);
    await expect(page.getByText('Test cases, bug tracking and regression monitoring for Tri Coast OS.')).toBeVisible();
  });

  test('names the environment, release and build under test', async ({ page }) => {
    await openQA(page);
    await expect(page.getByText('Testing Staging')).toBeVisible();
    await expect(page.getByText(/Release 2026\.11/)).toBeVisible();
    await expect(page.getByText(/App v1\.4\.2/)).toBeVisible();
    await expect(page.getByText(/Staging is a non-production copy/)).toBeVisible();
  });

  test('exposes the six QA queues', async ({ page }) => {
    await openQA(page);
    for (const name of ['Overview', 'Test Manager', 'Bug Tracker', 'Regression', 'Reporting', 'Release Gate']) {
      await expect(page.getByRole('tab', { name })).toBeVisible();
    }
  });

  test('an admin can open the QA settings', async ({ page }) => {
    await openQA(page, ADMIN);
    await expect(qaHeader(page).getByRole('button', { name: /Settings/ })).toBeVisible();
  });

  test('a consultant gets no settings control', async ({ page }) => {
    await openQA(page, CONSULTANT);
    await expect(qaHeader(page).getByRole('button', { name: /Settings/ })).toHaveCount(0);
  });

  test('refresh re-reads the overview from the backend', async ({ page }) => {
    const app = await openQA(page);
    await app.waitForWrite((w) => w.fn === 'getQAOverview');
    await qaHeader(page).getByRole('button', { name: 'Refresh' }).click();
    await expect
      .poll(() => app.writes.filter((w) => w.fn === 'getQAOverview').length)
      .toBeGreaterThan(1);
  });
});

test.describe('QA dashboard — overview', () => {
  test('reports the suite size and pass rate', async ({ page }) => {
    await openQA(page);
    await expect(page.getByText('10 ready · 2 draft')).toBeVisible();
    await expect(page.getByText('83% pass rate')).toBeVisible();
  });

  test('reports open and critical bugs', async ({ page }) => {
    await openQA(page);
    await expect(page.getByText('9 logged all time')).toBeVisible();
    await expect(page.getByText('2 high')).toBeVisible();
  });

  test('breaks the bug lifecycle down by state', async ({ page }) => {
    await openQA(page);
    await expect(page.getByText('In progress').first()).toBeVisible();
    await expect(page.getByText('Reopened ever')).toBeVisible();
    await expect(page.getByText('Triaged')).toBeVisible();
  });

  test('compares the latest automated and manual runs', async ({ page }) => {
    await openQA(page);
    await expect(page.getByText('9/10 passed · 90% · 1 failed')).toBeVisible();
    await expect(page.getByText('3/4 passed · 75% · 1 failed')).toBeVisible();
  });

  test('lists the open bugs needing attention', async ({ page }) => {
    await openQA(page);
    await expect(page.getByText('Open bugs needing attention')).toBeVisible();
    await expect(page.getByText('BUG-001')).toBeVisible();
    await expect(page.getByText('Save button stuck on quotes')).toBeVisible();
  });

  test('the all-clear shows when nothing is open', async ({ page }) => {
    await openQA(page, ADMIN, { qaOverview: overview({ open_bug_list: [] }) });
    await expect(page.getByText('Nothing open')).toBeVisible();
  });
});

test.describe('QA dashboard — queues', () => {
  test('the test manager lists cases and opens a new one', async ({ page }) => {
    await openQA(page);
    await page.getByRole('tab', { name: 'Test Manager' }).click();
    await expect(page.getByText('Login works for an invited user')).toBeVisible();
    await page.getByRole('button', { name: /New test case/ }).click();
    await expect(page.getByRole('heading', { name: 'New test case' })).toBeVisible();
  });

  test('the test manager shows an empty state with no cases', async ({ page }) => {
    await openQA(page, ADMIN, { db: { QASettings: [], QATestCase: [], QABug: bugs() } });
    await page.getByRole('tab', { name: 'Test Manager' }).click();
    await expect(page.getByText('No test cases yet')).toBeVisible();
  });

  test('the bug tracker lists open bugs', async ({ page }) => {
    await openQA(page);
    await page.getByRole('tab', { name: 'Bug Tracker' }).click();
    await expect(page.getByText('Save button stuck on quotes')).toBeVisible();
    await expect(page.getByRole('button', { name: /Report bug/ })).toBeVisible();
  });

  test('the bug tracker has its own empty state', async ({ page }) => {
    await openQA(page, ADMIN, { db: { QASettings: [], QATestCase: testCases(), QABug: [] } });
    await page.getByRole('tab', { name: 'Bug Tracker' }).click();
    await expect(page.getByText('No bugs match these filters')).toBeVisible();
  });

  test('the regression tab accepts a manual report', async ({ page }) => {
    await openQA(page);
    await page.getByRole('tab', { name: 'Regression' }).click();
    await expect(page.getByText('Automated import')).toBeVisible();
    await expect(page.getByRole('button', { name: /Choose report/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Import results/ })).toBeVisible();
  });

  test('the release gate states that approval is not a deploy', async ({ page }) => {
    await openQA(page);
    await page.getByRole('tab', { name: 'Release Gate' }).click();
    await expect(page.getByText(/Approval records\s+the QA sign-off only/)).toBeVisible();
  });
});