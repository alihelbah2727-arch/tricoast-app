import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';
import { makeUser, ROLES } from './lib/fixtures.mjs';

/**
 * AFS cancellation and AFS change alerts (Batch P4c).
 *
 * Two halves, because a cancellation is only useful if the people building the
 * job hear about it:
 *
 *  A/B/C — Cancelling an AFS change order from the Builder. The action is
 *  offered only to the three roles the backend accepts, the dialog refuses to
 *  send without a category and a reason, what it sends is exactly the add-on's
 *  own id plus those two fields, a refusal keeps the dialog open instead of
 *  pretending success, and once cancelled the action is gone.
 *
 *  D/E — The persistent AFS alert card the project management, scheduling and
 *  contractor dashboards render. Alerts are scoped to the signed-in person,
 *  labelled by what happened, acknowledged in place, dismissable, and the Job
 *  action opens the PARENT job (the alert's quote_id is the parent, not the
 *  change order).
 *
 * What this file cannot prove, and does not claim: the backend's own role gate,
 * and that the alert rows are WRITTEN to the right people when the change
 * happens — that is `notifyAfsChange` inside cancelQuote/createAfsAddon, and it
 * is covered by the unit suite (tests/afsAlerts.test.js) and the live
 * integration suite. Here we prove the receiving end and the UI gate.
 *
 * Documented gap NOT covered here: a cancelled AFS add-on is still counted in
 * the parent job's rolled-up contract total (`afsRollup` filters nothing but
 * is_deleted). That is a Scheduling Hub figure, so it is pinned with the roll-up
 * batch rather than faked here.
 *
 * Fully mocked: no production record is read or written.
 */

const PARENT = 'cxl-parent';
const ADDON = 'cxl-addon';
const PM_EMAIL = 'pm.fixture@example.invalid';
const REP_EMAIL = 'rep.fixture@example.invalid';
const OTHER_PERSON_EMAIL = 'someone.else@example.invalid';

const parentQuote = (extra = {}) => ({
  id: PARENT,
  quote_number: 'TC-CXL-P',
  customer_name: 'Cancel Fixture',
  customer_email: 'cancel@example.invalid',
  customer_phone: '4165550123',
  renovation_type: '3PC Bathroom',
  status: 'Sold',
  is_active: true,
  is_deleted: false,
  region: 'Ontario',
  store_number: '7001',
  sales_rep_name: 'Rep Fixture',
  sales_rep_email: REP_EMAIL,
  quote_date: '2026-10-02',
  sold_date: '2026-10-06',
  tax_rate: 13,
  subtotal: 1000,
  total: 1130,
  trade_contractors: { Plumbing: 'ACME Plumbing' },
  created_date: '2026-10-02T01:00:00Z',
  updated_date: '2026-10-02T01:00:00Z',
  ...extra,
});

/** A post-signing change order on that job — what gets cancelled. */
const afsAddon = (extra = {}) => ({
  id: ADDON,
  parent_quote_id: PARENT,
  quote_number: 'TC-CXL-A',
  customer_name: 'Cancel Fixture',
  customer_email: 'cancel@example.invalid',
  customer_phone: '4165550123',
  renovation_type: 'AFS Add-on',
  status: 'Sold',
  is_active: true,
  is_deleted: false,
  region: 'Ontario',
  store_number: '7001',
  sales_rep_name: 'Rep Fixture',
  sales_rep_email: REP_EMAIL,
  quote_date: '2026-10-08',
  tax_rate: 13,
  subtotal: 100,
  tax_amount: 13,
  total: 113,
  created_date: '2026-10-08T01:00:00Z',
  updated_date: '2026-10-08T01:00:00Z',
  ...extra,
});

const REASON = 'Customer changed their mind about the extra work';
const REASON_FIELD = 'Please provide additional details about the cancellation...';

/** One AFS alert row, as notifyAfsChange writes it. */
const afsAlert = (extra = {}) => ({
  id: 'ntf-afs-1',
  user_email: PM_EMAIL,
  type: 'afs_change',
  afs_action: 'created',
  quote_id: PARENT,
  quote_number: 'TC-CXL-P',
  afs_addon_id: ADDON,
  message: 'New AFS added for Cancel Fixture (TC-CXL-P) · change order TC-CXL-A · $113.00. Review the updated scope.',
  read: false,
  created_date: '2026-11-05T14:30:00Z',
  ...extra,
});

/** The Builder, opened on the change order. */
async function openAddon(page, { user = ROLES.admin(), addon = afsAddon(), ...fixtures } = {}) {
  const f = await mockApp(page, {
    user,
    quotes: [parentQuote(), addon],
    serviceLineItems: [
      { id: 'sl-cxl-parent', quote_id: PARENT, service_type: 'Plumbing', line_item_name: 'Replace faucet', quantity: 1, unit_price: 100, total_price: 100 },
      { id: 'sl-cxl-addon', quote_id: ADDON, service_type: 'AFS Service Adjustment', category: 'AFS Adjustment', line_item_name: 'Service adjustment — Replace faucet', quantity: 1, unit_price: 100, total_price: 100 },
    ],
    materialLineItems: [],
    ...fixtures,
  });
  await f.open('/quote/' + ADDON);
  await expect(page.getByRole('button', { name: 'More' })).toBeVisible({ timeout: 20000 });
  return f;
}

async function openActionsMenu(page) {
  await page.getByRole('button', { name: 'More' }).click();
  await expect(page.getByRole('menu')).toBeVisible();
}

async function openCancelDialog(page) {
  await openActionsMenu(page);
  await page.getByRole('menuitem', { name: 'Cancel Quote' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Cancel Quote TC-CXL-A');
  return dialog;
}

async function pickCategory(page, dialog, label = 'Customer Request') {
  await dialog.getByRole('combobox').click();
  await page.getByRole('option', { name: label }).click();
}

const cancelWrites = (f) => f.writes.filter((w) => w.fn === 'cancelQuote');

test.describe('AFS cancellation — who is offered the action', () => {
  test('an admin can cancel an AFS change order', async ({ page }) => {
    await openAddon(page, { user: ROLES.admin() });
    await openActionsMenu(page);
    await expect(page.getByRole('menuitem', { name: 'Cancel Quote' })).toBeVisible();
  });

  test('finance can cancel an AFS change order', async ({ page }) => {
    await openAddon(page, { user: ROLES.finance() });
    await openActionsMenu(page);
    await expect(page.getByRole('menuitem', { name: 'Cancel Quote' })).toBeVisible();
  });

  test('a contract admin can cancel an AFS change order', async ({ page }) => {
    await openAddon(page, { user: makeUser({ id: 'ca1', email: 'ca@example.invalid', full_name: 'Cara Contract', role: 'contract_admin' }) });
    await openActionsMenu(page);
    await expect(page.getByRole('menuitem', { name: 'Cancel Quote' })).toBeVisible();
  });

  test('a consultant is not offered the action at all', async ({ page }) => {
    await openAddon(page, { user: ROLES.salesRep() });
    await openActionsMenu(page);
    await expect(page.getByRole('menuitem', { name: 'Cancel Quote' })).toHaveCount(0);
  });
});

test.describe('AFS cancellation — the confirmation gate', () => {
  test('the destructive button stays disabled until a reason is typed', async ({ page }) => {
    await openAddon(page);
    const dialog = await openCancelDialog(page);
    const submit = dialog.getByRole('button', { name: 'Cancel Quote' });

    await expect(submit).toBeDisabled();
    await dialog.getByPlaceholder(REASON_FIELD).fill(REASON);
    await expect(submit).toBeEnabled();
  });

  test('a reason without a category is refused and nothing is sent', async ({ page }) => {
    const f = await openAddon(page);
    const dialog = await openCancelDialog(page);

    await dialog.getByPlaceholder(REASON_FIELD).fill(REASON);
    await dialog.getByRole('button', { name: 'Cancel Quote' }).click();

    await expect(page.getByText('Please select a cancellation category')).toBeVisible();
    expect(cancelWrites(f)).toEqual([]);
    await expect(dialog).toBeVisible();
  });

  test('the request carries the change order id, the reason and the category', async ({ page }) => {
    const f = await openAddon(page);
    const dialog = await openCancelDialog(page);

    await pickCategory(page, dialog);
    await dialog.getByPlaceholder(REASON_FIELD).fill(REASON);
    await dialog.getByRole('button', { name: 'Cancel Quote' }).click();

    const call = await f.waitForWrite((w) => w.fn === 'cancelQuote');
    // The add-on itself is cancelled, never the parent job behind it.
    expect(call.body).toEqual({
      quote_id: ADDON,
      cancellation_reason: REASON,
      cancellation_reason_category: 'Customer Request',
    });
  });

  test('Keep Quote closes the dialog and sends nothing', async ({ page }) => {
    const f = await openAddon(page);
    const dialog = await openCancelDialog(page);

    await dialog.getByPlaceholder(REASON_FIELD).fill(REASON);
    await dialog.getByRole('button', { name: 'Keep Quote' }).click();

    await expect(dialog).toHaveCount(0);
    expect(cancelWrites(f)).toEqual([]);
  });
});

test.describe('AFS cancellation — the outcome', () => {
  test('a successful cancellation closes the dialog and confirms it', async ({ page }) => {
    await openAddon(page);
    const dialog = await openCancelDialog(page);

    await pickCategory(page, dialog);
    await dialog.getByPlaceholder(REASON_FIELD).fill(REASON);
    await dialog.getByRole('button', { name: 'Cancel Quote' }).click();

    await expect(page.getByText('Quote TC-CXL-A has been cancelled successfully')).toBeVisible();
    await expect(dialog).toHaveCount(0);
  });

  test('a refused cancellation keeps the dialog open and reports the error', async ({ page }) => {
    await openAddon(page, {
      cancelQuoteFail: { status: 403, error: 'Only admin, finance and contract admin roles can cancel quotes' },
    });
    const dialog = await openCancelDialog(page);

    await pickCategory(page, dialog);
    await dialog.getByPlaceholder(REASON_FIELD).fill(REASON);
    await dialog.getByRole('button', { name: 'Cancel Quote' }).click();

    await expect(page.getByText('Only admin, finance and contract admin roles can cancel quotes')).toBeVisible();
    await expect(dialog).toBeVisible();
    await expect(page.getByText('Quote TC-CXL-A has been cancelled successfully')).toHaveCount(0);
  });

  test('the action is gone once the change order is cancelled', async ({ page }) => {
    await openAddon(page);
    const dialog = await openCancelDialog(page);

    await pickCategory(page, dialog);
    await dialog.getByPlaceholder(REASON_FIELD).fill(REASON);
    await dialog.getByRole('button', { name: 'Cancel Quote' }).click();
    await expect(dialog).toHaveCount(0);

    await openActionsMenu(page);
    await expect(page.getByRole('menuitem', { name: 'Cancel Quote' })).toHaveCount(0);
  });

  test('a retry after a refusal resends the same, unchanged payload', async ({ page }) => {
    const f = await openAddon(page, { cancelQuoteFailCount: 1 });
    const dialog = await openCancelDialog(page);

    await pickCategory(page, dialog);
    await dialog.getByPlaceholder(REASON_FIELD).fill(REASON);
    await dialog.getByRole('button', { name: 'Cancel Quote' }).click();
    await f.waitForWrite((w) => w.fn === 'cancelQuote');

    await dialog.getByRole('button', { name: 'Cancel Quote' }).click();
    await expect(page.getByText('Quote TC-CXL-A has been cancelled successfully')).toBeVisible();

    const bodies = cancelWrites(f).map((w) => w.body);
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toEqual(bodies[0]);
  });
});

/** Project Manager hub — the dashboard that hosts the AFS alert card. */
async function openAlerts(page, { alerts = [], user, extra = {} } = {}) {
  const f = await mockApp(page, {
    user: user || makeUser({ id: 'pm1', email: PM_EMAIL, full_name: 'PM Fixture', role: 'project_manager' }),
    quotes: [parentQuote(), afsAddon()],
    notifications: alerts,
    ...extra,
  });
  await f.open('/project-manager');
  await expect(page.getByRole('heading', { name: 'Project Manager' })).toBeVisible({ timeout: 20000 });
  return f;
}

const alertRow = (page, text) => page.locator('li').filter({ hasText: text }).first();

test.describe('AFS change alerts — what the dashboard shows', () => {
  test('a cancelled change order is announced as an AFS cancellation', async ({ page }) => {
    await openAlerts(page, {
      alerts: [afsAlert({ id: 'ntf-cxl', afs_action: 'cancelled', message: 'AFS cancelled for Cancel Fixture (TC-CXL-P) · change order TC-CXL-A.' })],
    });

    const row = alertRow(page, 'AFS cancelled for Cancel Fixture');
    await expect(row).toBeVisible();
    await expect(row).toContainText('AFS Cancelled');
  });

  test('created and updated alerts carry their own labels', async ({ page }) => {
    await openAlerts(page, {
      alerts: [
        afsAlert({ id: 'ntf-new', afs_action: 'created', message: 'New AFS added for Cancel Fixture (TC-CXL-P).' }),
        afsAlert({ id: 'ntf-upd', afs_action: 'updated', message: 'AFS updated for Cancel Fixture (TC-CXL-P).' }),
      ],
    });

    await expect(alertRow(page, 'New AFS added for Cancel Fixture')).toContainText('New AFS');
    await expect(alertRow(page, 'AFS updated for Cancel Fixture')).toContainText('AFS Updated');
  });

  test('only the signed-in person’s alerts are shown', async ({ page }) => {
    await openAlerts(page, {
      alerts: [
        afsAlert({ id: 'ntf-mine', message: 'New AFS added for Cancel Fixture (TC-CXL-P).' }),
        afsAlert({ id: 'ntf-theirs', user_email: OTHER_PERSON_EMAIL, message: 'Someone else’s change order alert.' }),
      ],
    });

    await expect(alertRow(page, 'New AFS added for Cancel Fixture')).toBeVisible();
    await expect(page.getByText('Someone else’s change order alert.')).toHaveCount(0);
  });

  test('with no alerts the card is not rendered at all', async ({ page }) => {
    await openAlerts(page, { alerts: [] });
    await expect(page.getByText('AFS Alerts')).toHaveCount(0);
  });
});

test.describe('AFS change alerts — acting on them', () => {
  test('acknowledging marks only that alert read', async ({ page }) => {
    const f = await openAlerts(page, {
      alerts: [
        afsAlert({ id: 'ntf-one', message: 'New AFS added for Cancel Fixture (TC-CXL-P).' }),
        afsAlert({ id: 'ntf-two', message: 'AFS updated for Cancel Fixture (TC-CXL-P).' }),
      ],
    });

    await alertRow(page, 'New AFS added for Cancel Fixture').getByTitle('Acknowledge').click();

    const write = await f.waitForWrite(
      (w) => w.entity === 'Notification' && w.method === 'PUT' && w.suffix === 'ntf-one'
    );
    expect(write.body).toEqual({ read: true });
    // The other alert is untouched and still offers its acknowledge control.
    await expect(page.getByTitle('Acknowledge')).toHaveCount(1);
  });

  test('dismissing deletes the alert row', async ({ page }) => {
    const f = await openAlerts(page, {
      alerts: [
        afsAlert({ id: 'ntf-drop', message: 'New AFS added for Cancel Fixture (TC-CXL-P).' }),
        afsAlert({ id: 'ntf-keep', message: 'AFS updated for Cancel Fixture (TC-CXL-P).' }),
      ],
    });

    await alertRow(page, 'New AFS added for Cancel Fixture').getByTitle('Dismiss').click();

    const write = await f.waitForWrite(
      (w) => w.entity === 'Notification' && w.method === 'DELETE' && w.suffix === 'ntf-drop'
    );
    expect(write.suffix).toBe('ntf-drop');
    await expect(alertRow(page, 'New AFS added for Cancel Fixture')).toHaveCount(0);
    await expect(alertRow(page, 'AFS updated for Cancel Fixture')).toBeVisible();
  });

  test('the Job action opens the parent job, not the change order', async ({ page }) => {
    await openAlerts(page, { alerts: [afsAlert()] });

    await alertRow(page, 'New AFS added for Cancel Fixture').getByRole('button', { name: 'Job' }).click();

    await expect(page).toHaveURL(new RegExp('/quote/' + PARENT + '(\\?|$)'));
  });

  test('acknowledge all clears every unread alert in one request', async ({ page }) => {
    const f = await openAlerts(page, {
      alerts: [
        afsAlert({ id: 'ntf-a', message: 'New AFS added for Cancel Fixture (TC-CXL-P).' }),
        afsAlert({ id: 'ntf-b', afs_action: 'cancelled', message: 'AFS cancelled for Cancel Fixture (TC-CXL-P).' }),
      ],
    });

    await expect(page.getByText('2 new')).toBeVisible();
    await page.getByRole('button', { name: 'Acknowledge all' }).click();

    const write = await f.waitForWrite(
      (w) => w.entity === 'Notification' && w.method === 'PUT' && w.suffix === 'bulk'
    );
    expect(write.body).toEqual([
      { id: 'ntf-a', read: true },
      { id: 'ntf-b', read: true },
    ]);
    await expect(page.getByTitle('Acknowledge')).toHaveCount(0);
  });
});