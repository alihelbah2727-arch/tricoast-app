import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Payroll — the monthly staff payment ledger.
 *
 * Grounded in src/pages/Payroll.jsx:
 *  - the h1 "Payroll", the "Add Record" button and the month/year period
 *    selector (MONTHS + three years), defaulting to the current period;
 *  - four KPI cards: Total Gross Pay, Total Net Pay, Total Commissions and
 *    Paid Records ("<paid> / <total>"), each summed over the period's records;
 *  - the "Payroll Records — <Month> <Year>" table with employee, department,
 *    base, commission, bonuses, deductions (shown as "- $x"), gross, net, a
 *    status pill (Draft / Approved / Paid) and the Totals footer row;
 *  - the per-status actions: Draft offers Approve, Approved offers Mark Paid,
 *    Paid shows "Paid <date>";
 *  - the empty state for a period with no records;
 *  - the record dialog: employee select (Active employees only), the four money
 *    inputs, the live Gross / Deductions / Net strip, and Create Record gated on
 *    an employee being chosen.
 */

const NOW = new Date();
const MONTH = NOW.getMonth() + 1;
const YEAR = NOW.getFullYear();
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTH_NAME = MONTH_NAMES[MONTH - 1];

const record = (o = {}) => ({
  id: 'pr1',
  employee_name: 'Ada Employee',
  employee_email: 'ada@example.invalid',
  department: 'Finance',
  pay_period_month: MONTH,
  pay_period_year: YEAR,
  base_salary: 4000,
  commission_amount: 500,
  bonuses: 250,
  deductions: 150,
  gross_pay: 4750,
  net_pay: 4600,
  status: 'Draft',
  ...o,
});

const RECORDS = () => [
  record(),
  record({ id: 'pr2', employee_name: 'Bob Builder', department: 'Scheduling', base_salary: 3000, commission_amount: 0, bonuses: 0, deductions: 0, gross_pay: 3000, net_pay: 3000, status: 'Approved' }),
  record({ id: 'pr3', employee_name: 'Cleo Cashier', department: 'Operations', base_salary: 2000, commission_amount: 0, bonuses: 0, deductions: 0, gross_pay: 2000, net_pay: 2000, status: 'Paid', paid_date: '2026-11-05' }),
];

const EMPLOYEES = () => [
  { id: 'emp1', full_name: 'Ada Employee', email: 'ada@example.invalid', department: 'Finance', status: 'Active', is_archived: false },
  { id: 'emp2', full_name: 'Bob Builder', email: 'bob@example.invalid', department: 'Scheduling', status: 'Active', is_archived: false },
  { id: 'emp3', full_name: 'Casey Past', email: 'casey@example.invalid', department: 'Finance', status: 'Inactive', is_archived: false },
];

async function openPayroll(page, records = RECORDS(), employees = EMPLOYEES()) {
  const app = await mockApp(page, {
    db: { PayrollRecord: records, Employee: employees },
  });
  await app.open('/payroll');
  await expect(page.getByRole('heading', { name: 'Payroll', level: 1 })).toBeVisible();
  return app;
}

test.describe('payroll — period and totals', () => {
  test('names the ledger and its purpose', async ({ page }) => {
    await openPayroll(page);
    await expect(page.getByText('Track monthly staff payments, base salaries, and commissions')).toBeVisible();
    await expect(page.getByRole('button', { name: /Add Record/ })).toBeVisible();
  });

  test('defaults to the current month and year', async ({ page }) => {
    await openPayroll(page);
    await expect(page.getByText(`${MONTH_NAME} ${YEAR}`, { exact: true })).toBeVisible();
  });

  test('totals gross pay across the period', async ({ page }) => {
    await openPayroll(page);
    await expect(page.getByText('Total Gross Pay')).toBeVisible();
    await expect(page.getByText('$9,750.00')).toBeVisible();
  });

  test('totals net pay across the period', async ({ page }) => {
    await openPayroll(page);
    await expect(page.getByText('Total Net Pay')).toBeVisible();
    await expect(page.getByText('$9,600.00')).toBeVisible();
  });

  test('totals commission separately from base pay', async ({ page }) => {
    await openPayroll(page);
    await expect(page.getByText('Total Commissions')).toBeVisible();
    await expect(page.getByText('$500.00')).toBeVisible();
  });

  test('counts how many records are already paid', async ({ page }) => {
    await openPayroll(page);
    await expect(page.getByText('Paid Records')).toBeVisible();
    await expect(page.getByText('1 / 3')).toBeVisible();
  });

  test('choosing another month switches the ledger to that period', async ({ page }) => {
    await openPayroll(page);
    const other = MONTH === 1 ? 'February' : 'January';
    await page.getByRole('combobox').first().click();
    await page.getByRole('option', { name: other }).click();
    await expect(page.getByText('No payroll records for this period.')).toBeVisible();
  });
});

test.describe('payroll — records table', () => {
  test('titles the table with the period under review', async ({ page }) => {
    await openPayroll(page);
    await expect(page.getByText(`Payroll Records — ${MONTH_NAME} ${YEAR}`)).toBeVisible();
  });

  test('lists each employee with their department and money columns', async ({ page }) => {
    await openPayroll(page);
    await expect(page.getByRole('columnheader', { name: 'Employee' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Net Pay' })).toBeVisible();
    const row = page.getByRole('row', { name: /Ada Employee/ });
    await expect(row).toBeVisible();
    await expect(row).toContainText('Finance');
    await expect(row).toContainText('$4,000.00');
    await expect(row).toContainText('$4,600.00');
  });

  test('shows deductions as a negative amount', async ({ page }) => {
    await openPayroll(page);
    const row = page.getByRole('row', { name: /Ada Employee/ });
    await expect(row).toContainText('- $150.00');
  });

  test('stamps each record with its status', async ({ page }) => {
    await openPayroll(page);
    await expect(page.getByRole('row', { name: /Ada Employee/ })).toContainText('Draft');
    await expect(page.getByRole('row', { name: /Bob Builder/ })).toContainText('Approved');
    await expect(page.getByRole('row', { name: /Cleo Cashier/ })).toContainText('Paid');
  });

  test('foots the columns in a Totals row', async ({ page }) => {
    await openPayroll(page);
    const totals = page.getByRole('row', { name: /Totals/ });
    await expect(totals).toContainText('$7,000.00');
    await expect(totals).toContainText('$9,600.00');
  });

  test('a paid record shows the date it was paid', async ({ page }) => {
    await openPayroll(page);
    await expect(page.getByText('Paid Nov 5')).toBeVisible();
  });
});

test.describe('payroll — approval flow', () => {
  test('Approving a draft writes the Approved status', async ({ page }) => {
    const app = await openPayroll(page);
    await page.getByRole('row', { name: /Ada Employee/ }).getByRole('button', { name: 'Approve' }).click();
    const write = await app.waitForWrite((w) => w.entity === 'PayrollRecord' && w.method === 'PUT');
    expect(write.body.status).toBe('Approved');
    expect(write.body.approved_at).toBeTruthy();
  });

  test('Mark Paid stamps the payment date', async ({ page }) => {
    const app = await openPayroll(page);
    await page.getByRole('row', { name: /Bob Builder/ }).getByRole('button', { name: 'Mark Paid' }).click();
    const write = await app.waitForWrite((w) => w.entity === 'PayrollRecord' && w.body && w.body.status === 'Paid');
    expect(write.body.paid_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

test.describe('payroll — record dialog', () => {
  test('Add Record opens an empty record form', async ({ page }) => {
    await openPayroll(page);
    await page.getByRole('button', { name: /Add Record/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('New Payroll Record')).toBeVisible();
    for (const label of ['Employee', 'Base Salary ($)', 'Commission Earned ($)', 'Bonuses ($)', 'Deductions ($)', 'Notes']) {
      await expect(dialog.getByText(label, { exact: true })).toBeVisible();
    }
  });

  test('a record cannot be created without an employee', async ({ page }) => {
    await openPayroll(page);
    await page.getByRole('button', { name: /Add Record/ }).click();
    const dialog = page.getByRole('dialog');
    const create = dialog.getByRole('button', { name: 'Create Record' });
    await expect(create).toBeDisabled();
    await dialog.getByText('Select employee...').click();
    await expect(page.getByRole('option', { name: /Ada Employee/ })).toBeVisible();
    await page.getByRole('option', { name: /Ada Employee/ }).click();
    await expect(create).toBeEnabled();
  });

  test('inactive employees are not offered for a new record', async ({ page }) => {
    await openPayroll(page);
    await page.getByRole('button', { name: /Add Record/ }).click();
    await page.getByRole('dialog').getByText('Select employee...').click();
    await expect(page.getByRole('option', { name: /Casey Past/ })).toHaveCount(0);
  });

  test('the form computes gross and net pay as amounts are entered', async ({ page }) => {
    await openPayroll(page);
    await page.getByRole('button', { name: /Add Record/ }).click();
    const dialog = page.getByRole('dialog');
    const amounts = dialog.getByPlaceholder('0.00');
    await amounts.nth(0).fill('1000');
    await amounts.nth(1).fill('500');
    await amounts.nth(2).fill('250');
    await amounts.nth(3).fill('150');
    await expect(dialog.getByText('$1,750.00')).toBeVisible();
    await expect(dialog.getByText('$1,600.00')).toBeVisible();
  });
});