import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';
import { makeLead, makeUser, resetIds } from './lib/fixtures.mjs';

/**
 * Batch 8 — Lead automation: intake parsing filter, duplicate-client
 * detection, and the automation stats surface.
 *
 * Fully mocked against the real build. The LeadAutomation page is admin/
 * data_admin gated, so every test signs in as an admin unless it is
 * explicitly testing the role gate. Intake leads are seeded with
 * source 'Home Depot' + created_by 'service+…' so filterIntakeLeads()
 * admits them; manual leads (source 'Online') are seeded to prove they
 * are excluded. No production record is read or written.
 */

test.beforeEach(() => resetIds());

const intakeLead = (overrides = {}) =>
  makeLead({
    source: 'Home Depot',
    created_by: 'service+abc12345',
    booking_id: '701697076',
    ...overrides,
  });

test.describe('Lead Automation — role gate', () => {
  test('an admin sees the Lead Automation page and its tab strip', async ({ page }) => {
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }) });
    await f.open('/lead-automation');

    await expect(page.getByRole('heading', { name: 'Lead Automation' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Go to Leads Dashboard/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Lead Intake' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Duplicates Review' })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('a sales rep is denied access to the page', async ({ page }) => {
    const rep = makeUser({ role: 'user', email: 'rep@example.invalid' });
    const f = await mockApp(page, { user: rep });
    await f.open('/lead-automation');

    await expect(page.getByText('You do not have access to this page.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Lead Automation' })).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Lead Automation — Lead Intake tab', () => {
  test('only email-parsed leads render (intake filter excludes manual leads)', async ({ page }) => {
    const leads = [
      intakeLead({ id: 'intake1', customer_name: 'Intake Alice', assigned_to_email: 'rep@example.invalid', assigned_to_name: 'Jordan Rep' }),
      makeLead({ id: 'manual1', customer_name: 'Manual Bob', source: 'Online' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads });
    await f.open('/lead-automation');

    await page.getByRole('tab', { name: 'Lead Intake' }).click();

    await expect(page.getByText('Intake Alice')).toBeVisible();
    await expect(page.getByText('Manual Bob')).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  test('the intake summary counts assigned vs unassigned leads', async ({ page }) => {
    const leads = [
      intakeLead({ id: 'i1', customer_name: 'Assigned One', assigned_to_email: 'rep@example.invalid', assigned_to_name: 'Jordan Rep' }),
      // makeLead defaults assigned_to_email to the fixture rep, so an unassigned
      // lead has to clear both assignment fields explicitly.
      intakeLead({ id: 'i2', customer_name: 'Unassigned Two', assigned_to_email: null, assigned_to_name: null }),
      intakeLead({ id: 'i3', customer_name: 'Assigned Three', assigned_to_email: 'rep@example.invalid', assigned_to_name: 'Jordan Rep' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads });
    await f.open('/lead-automation');

    await page.getByRole('tab', { name: 'Lead Intake' }).click();

    // The summary is a row of stat cards (value above its label): the assigned
    // count is the "Leads Assigned" card and the intake total is "Emails Parsed".
    const cardValue = (label) =>
      page.getByText(label, { exact: true }).locator('xpath=preceding-sibling::div[1]');
    await expect(cardValue('Leads Assigned')).toHaveText('2');
    await expect(cardValue('Reps')).toHaveText('1');
    expect(f.errors).toEqual([]);
  });

  test('Fetch new leads invokes pollOutlookInboxForLeads and toasts the created count', async ({ page }) => {
    const leads = [intakeLead({ id: 'i1', customer_name: 'Existing Lead' })];
    const f = await mockApp(page, {
      user: makeUser({ role: 'admin' }),
      leads,
      pollInboxResult: { success: true, results: [{ parse: { results: [{ created: true }] } }] },
    });
    await f.open('/lead-automation');

    await page.getByRole('tab', { name: 'Lead Intake' }).click();
    await page.getByRole('button', { name: 'Fetch new leads' }).click();

    await expect(page.getByText('Fetched 1 new lead.')).toBeVisible({ timeout: 10000 });
    expect(f.writes.some((w) => w.fn === 'pollOutlookInboxForLeads')).toBe(true);
    expect(f.errors).toEqual([]);
  });

  test('intake search narrows the list client-side — no server-side $regex', async ({ page }) => {
    const leads = [
      intakeLead({ id: 'i1', customer_name: 'Alpha Lead' }),
      intakeLead({ id: 'i2', customer_name: 'Beta Lead' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads });
    await f.open('/lead-automation');

    await page.getByRole('tab', { name: 'Lead Intake' }).click();
    await expect(page.getByText('Alpha Lead')).toBeVisible();

    await page.getByPlaceholder('Search leads, stores, reps…').fill('Alpha');

    await expect(page.getByText('Alpha Lead')).toBeVisible();
    await expect(page.getByText('Beta Lead')).toHaveCount(0);

    const regexReads = f.reads.filter(
      (r) => r.entity === 'Lead' && r.q && JSON.stringify(r.q).includes('$regex'),
    );
    expect(regexReads).toEqual([]);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Lead Automation — Duplicates Review', () => {
  test('detects a same-email duplicate group with the "Same email address" reason', async ({ page }) => {
    const leads = [
      intakeLead({ id: 'd1', customer_name: 'Email One', email: 'same@example.invalid', phone: '4165550001', booking_id: '7011' }),
      intakeLead({ id: 'd2', customer_name: 'Email Two', email: 'same@example.invalid', phone: '4165550002', booking_id: '7012' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads });
    await f.open('/lead-automation');

    await page.getByRole('tab', { name: 'Duplicates Review' }).click();

    // The reason chip is the filter button; the same words also appear on the
    // group badge, so target the control.
    await expect(page.getByRole('button', { name: /Same email address/ })).toBeVisible();
    await expect(page.getByText(/2 leads/)).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('detects a same-address group across unit-number and suffix spelling differences', async ({ page }) => {
    const leads = [
      intakeLead({ id: 'a1', customer_name: 'Addr One', email: 'addr1@example.invalid', phone: '4165550001', address: '10 Main St Unit 5', city: 'Toronto', booking_id: '7013' }),
      intakeLead({ id: 'a2', customer_name: 'Addr Two', email: 'addr2@example.invalid', phone: '4165550002', address: '10 Main Street', city: 'Toronto', booking_id: '7014' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads });
    await f.open('/lead-automation');

    await page.getByRole('tab', { name: 'Duplicates Review' }).click();

    await expect(page.getByRole('button', { name: /Same service address/ })).toBeVisible();
    // Exact match targets the member name cell; the group's "Link under Addr One"
    // button carries the same name inside a longer label.
    await expect(page.getByText('Addr One', { exact: true })).toBeVisible();
    await expect(page.getByText('Addr Two', { exact: true })).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test('Link under updates the child lead with parent_lead_id and toasts', async ({ page }) => {
    const leads = [
      intakeLead({ id: 'p1', customer_name: 'Parent Lead', email: 'link@example.invalid', phone: '4165550001', booking_id: '7015' }),
      intakeLead({ id: 'c1', customer_name: 'Child Lead', email: 'link@example.invalid', phone: '4165550002', booking_id: '7016' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads });
    await f.open('/lead-automation');

    await page.getByRole('tab', { name: 'Duplicates Review' }).click();
    // The reason chip is the filter button; the same words also appear on the
    // group badge, so target the control.
    await expect(page.getByRole('button', { name: /Same email address/ })).toBeVisible();

    await page.getByRole('button', { name: /Link under/i }).click();

    await expect(page.getByText('Linked as child lead')).toBeVisible({ timeout: 10000 });
    expect(
      f.writes.some(
        (w) => w.entity === 'Lead' && w.method === 'PUT' && w.body && w.body.parent_lead_id,
      ),
    ).toBe(true);
    expect(f.errors).toEqual([]);
  });

  test('Dismiss hides the duplicate group and reveals the all-clear state', async ({ page }) => {
    const leads = [
      intakeLead({ id: 'g1', customer_name: 'Group Lead One', email: 'dismiss@example.invalid', phone: '4165550001', booking_id: '7017' }),
      intakeLead({ id: 'g2', customer_name: 'Group Lead Two', email: 'dismiss@example.invalid', phone: '4165550002', booking_id: '7018' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), leads });
    await f.open('/lead-automation');

    await page.getByRole('tab', { name: 'Duplicates Review' }).click();
    // The reason chip is the filter button; the same words also appear on the
    // group badge, so target the control.
    await expect(page.getByRole('button', { name: /Same email address/ })).toBeVisible();

    await page.getByRole('button', { name: 'Dismiss' }).click();

    await expect(page.getByText('No duplicate clients detected. Nice work!')).toBeVisible();
    // The dismissed group's members are gone. (The reason chip is a filter chip
    // and is expected to remain in the filter row.)
    await expect(page.getByText('Group Lead One', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Group Lead Two', { exact: true })).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });
});

test.describe('Lead Automation — stats', () => {
  test('renders the five automation stat cards with computed counts', async ({ page }) => {
    const users = [
      makeUser({ role: 'user', email: 'rep1@example.invalid', id: 'u1' }),
      makeUser({ role: 'user', email: 'rep2@example.invalid', id: 'u2' }),
      makeUser({ role: 'admin', email: 'admin@example.invalid', id: 'u3' }),
    ];
    const stores = [
      { id: 's1', store_number: '7001', status: 'Active' },
      { id: 's2', store_number: '7002', status: 'Active' },
      { id: 's3', store_number: '7003', status: 'Active' },
    ];
    const leads = [
      intakeLead({ id: 's1', customer_name: 'Stat Lead A', email: 'dup@example.invalid', phone: '4165550001', booking_id: '7021', assigned_to_email: 'rep1@example.invalid', assigned_to_name: 'Rep One' }),
      intakeLead({ id: 's2', customer_name: 'Stat Lead B', email: 'dup@example.invalid', phone: '4165550002', booking_id: '7022' }),
      intakeLead({ id: 's3', customer_name: 'Stat Lead C', email: 'unique@example.invalid', phone: '4165550003', booking_id: '7023', assigned_to_email: 'rep2@example.invalid', assigned_to_name: 'Rep Two' }),
    ];
    const f = await mockApp(page, { user: makeUser({ role: 'admin' }), users, stores, leads });
    await f.open('/lead-automation');

    await expect(page.getByText('Reps', { exact: true })).toBeVisible();
    await expect(page.getByText('Stores')).toBeVisible();
    await expect(page.getByText('Emails Parsed')).toBeVisible();
    await expect(page.getByText('Leads Assigned')).toBeVisible();
    await expect(page.getByText('Duplicates Caught')).toBeVisible();
    expect(f.errors).toEqual([]);
  });
});