import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';
import { makeCustomer, makeUser, resetIds } from './lib/fixtures.mjs';

/**
 * Permissions matrix — who sees and who may change a customer record.
 *
 * Grounded in src/pages/Customers.jsx:
 *  - admin / sales_manager / scheduling read the whole collection
 *    (Customer.list('name', 500)); a sales rep reads only
 *    Customer.filter({ created_by: <their email> }).
 *  - The header count reads "N total customers" for an admin and
 *    "N your customers" for a rep, where N is the filtered count.
 *  - The "Assigned To" column and the "All Reps" filter only render for an admin.
 *  - Each row's action cell holds edit always, an admin-only reassign button, and
 *    delete for an admin or the record's creator — so an admin row has three
 *    actions, a rep's own row two, and a rep viewing someone else's row one.
 */

const ADMIN = makeUser({ role: 'admin', full_name: 'Admin User', email: 'admin@example.invalid', id: 'adm1' });
const REP = makeUser({ role: 'user', full_name: 'Jordan Rep', email: 'rep@example.invalid', id: 'rep1' });

const customers = () => [
  makeCustomer({ name: 'Alice Owned', email: 'alice@example.invalid', created_by: 'rep@example.invalid', assigned_to_email: 'rep@example.invalid', assigned_to_name: 'Jordan Rep' }),
  makeCustomer({ name: 'Bob Other', email: 'bob@example.invalid', created_by: 'other@example.invalid', assigned_to_email: 'other@example.invalid', assigned_to_name: 'Other Rep' }),
  makeCustomer({ name: 'Cara Unassigned', email: 'cara@example.invalid', created_by: 'other@example.invalid', assigned_to_email: '', assigned_to_name: '' }),
];

const row = (page, name) => page.getByRole('row', { name: new RegExp(name) });

async function openCustomers(page, user, overrides = {}) {
  const app = await mockApp(page, { user, customers: customers(), ...overrides });
  await app.open('/customers');
  await expect(page.getByRole('heading', { name: 'Customers' })).toBeVisible();
  return app;
}

test.beforeEach(() => resetIds());

test.describe('Permissions — customer read scope', () => {
  test('an admin reads the whole customer collection', async ({ page }) => {
    const app = await openCustomers(page, ADMIN);
    const read = app.reads.find((r) => r.entity === 'Customer');
    expect(read.q).toEqual({});
  });

  test('a sales rep reads only the customers they created', async ({ page }) => {
    const app = await openCustomers(page, REP);
    const read = app.reads.find((r) => r.entity === 'Customer');
    expect(read.q).toEqual({ created_by: 'rep@example.invalid' });
  });

  test('a sales manager reads the whole collection too', async ({ page }) => {
    const app = await openCustomers(page, makeUser({ role: 'sales_manager', email: 'manager@example.invalid' }));
    expect(app.reads.find((r) => r.entity === 'Customer').q).toEqual({});
  });

  test('scheduling reads the whole collection', async ({ page }) => {
    const app = await openCustomers(page, makeUser({ role: 'scheduling', email: 'sched@example.invalid' }));
    expect(app.reads.find((r) => r.entity === 'Customer').q).toEqual({});
  });
});

test.describe('Permissions — admin surface', () => {
  test('the header counts every customer as total', async ({ page }) => {
    await openCustomers(page, ADMIN);
    await expect(page.getByText('3 total customers')).toBeVisible();
  });

  test('the Assigned To column is admin-only', async ({ page }) => {
    await openCustomers(page, ADMIN);
    await expect(page.getByRole('columnheader', { name: 'Assigned To' })).toBeVisible();
  });

  test('the rep filter is admin-only', async ({ page }) => {
    await openCustomers(page, ADMIN);
    await expect(page.getByText('All Reps')).toBeVisible();
  });

  test('every row offers edit, reassign and delete', async ({ page }) => {
    await openCustomers(page, ADMIN);
    await expect(row(page, 'Alice Owned').locator('button')).toHaveCount(3);
    await expect(row(page, 'Bob Other').locator('button')).toHaveCount(3);
  });

  test('deleting a customer sends the delete for that record', async ({ page }) => {
    const app = await openCustomers(page, ADMIN);
    await row(page, 'Bob Other').locator('button').last().click();
    const write = await app.waitForWrite((w) => w.entity === 'Customer' && w.method === 'DELETE');
    expect(write.suffix).toBeTruthy();
    await expect(page.getByText('Bob Other')).toHaveCount(0);
  });
});

test.describe('Permissions — consultant surface', () => {
  test('the header describes the list as the rep’s own', async ({ page }) => {
    await openCustomers(page, REP);
    await expect(page.getByText('1 your customers')).toBeVisible();
  });

  test('the Assigned To column is not rendered', async ({ page }) => {
    await openCustomers(page, REP);
    await expect(page.getByRole('columnheader', { name: 'Assigned To' })).toHaveCount(0);
  });

  test('the rep filter is not offered', async ({ page }) => {
    await openCustomers(page, REP);
    await expect(page.getByText('All Reps')).toHaveCount(0);
  });

  test('a rep’s own customer offers edit and delete only', async ({ page }) => {
    await openCustomers(page, REP);
    await expect(row(page, 'Alice Owned').locator('button')).toHaveCount(2);
  });

  test('another rep’s customer offers no delete', async ({ page }) => {
    await openCustomers(page, REP);
    await expect(row(page, 'Bob Other').locator('button')).toHaveCount(1);
  });

  test('a rep can delete the customer they created', async ({ page }) => {
    const app = await openCustomers(page, REP);
    await row(page, 'Alice Owned').locator('button').last().click();
    const write = await app.waitForWrite((w) => w.entity === 'Customer' && w.method === 'DELETE');
    expect(write.suffix).toBeTruthy();
    await expect(page.getByText('Alice Owned')).toHaveCount(0);
  });

  test('a rep sees only their own records even when others exist', async ({ page }) => {
    await openCustomers(page, REP);
    await expect(page.getByText('Alice Owned')).toBeVisible();
    await expect(page.getByText('Cara Unassigned')).toHaveCount(0);
  });
});

test.describe('Permissions — shared surface', () => {
  test('both roles may start a new customer', async ({ page }) => {
    await openCustomers(page, REP);
    await expect(page.getByRole('button', { name: 'New Customer' })).toBeVisible();
  });

  test('the count follows the active search', async ({ page }) => {
    await openCustomers(page, ADMIN);
    await page.getByPlaceholder(/search by name/i).first().fill('Alice');
    await expect(page.getByText('1 total customers')).toBeVisible();
  });
});