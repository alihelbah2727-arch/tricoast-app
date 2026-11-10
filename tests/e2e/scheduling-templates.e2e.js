import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Scheduling templates — the recipe editor behind every generated job schedule.
 *
 * Source of truth (src/pages/SchedulingTemplates.jsx):
 *  - Non-admins get ONLY "Only admins can edit scheduling templates." — there is
 *    no read-only list for them.
 *  - A template card shows name, renovation_type and "{n} tasks"; Duplicate
 *    clones it into the editor as "<name> (Copy)" without saving.
 *  - New Template seeds { name: 'New Template', renovation_type:
 *    RENOVATION_TYPES[0] ('3PC Bathroom'), is_active: true, tasks: [] }.
 *  - Add Task appends { name: 'New Task', trade: 'General', duration_days: 1,
 *    sequence: n, depends_on: [previous task id] }.
 *  - save() renumbers sequence 1..n, coerces duration_days to a number and
 *    defaults trade to 'General'; an existing draft is a PUT, a new one a POST.
 *  - removeTask drops the task, strips it from every depends_on, and renumbers.
 *  - "Day N" pills follow same_day_with_prev: a task sharing its predecessor's
 *    day reuses the previous day number.
 */

const adminUser = { id: 'st-admin', email: 'admin@example.invalid', full_name: 'Tpl Admin', role: 'admin', passcode_verified: true, region: 'Ontario', first_sign_in_date: '2026-01-01' };
const pmUser = { ...adminUser, id: 'st-pm', email: 'pm@example.invalid', full_name: 'PM User', role: 'project_manager' };

const templates = [
  {
    id: 'tpl-1',
    name: 'Bathroom Standard',
    renovation_type: '3PC Bathroom',
    description: 'Demo then rebuild',
    is_active: true,
    tasks: [
      { task_id: 't1', name: 'Demo', trade: 'Labour', duration_days: 1, sequence: 1, depends_on: [], same_day_with_prev: false },
      { task_id: 't2', name: 'Rough plumbing', trade: 'Plumbing', duration_days: 2, sequence: 2, depends_on: ['t1'], same_day_with_prev: false },
    ],
  },
  {
    id: 'tpl-2',
    name: 'Kitchen Standard',
    renovation_type: 'Full Kitchen Renovation',
    is_active: false,
    tasks: [],
  },
];

async function openTemplates(page, overrides = {}) {
  const app = await mockApp(page, {
    user: adminUser,
    quotes: [],
    db: { SchedulingTemplate: templates.map((t) => ({ ...t, tasks: (t.tasks || []).map((x) => ({ ...x })) })) },
    ...overrides,
  });
  await app.open('/scheduling-templates');
  return app;
}

test.describe('Scheduling templates — access gating', () => {
  test('an admin gets the template editor', async ({ page }) => {
    await openTemplates(page);
    await expect(page.getByRole('heading', { name: 'Scheduling Templates' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'New Template' })).toBeVisible();
  });

  test('a non-admin is told editing is admin-only', async ({ page }) => {
    await openTemplates(page, { user: pmUser });
    await expect(page.getByText('Only admins can edit scheduling templates.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'New Template' })).toHaveCount(0);
  });

  test('a non-admin never reads the template collection', async ({ page }) => {
    const app = await openTemplates(page, { user: pmUser });
    expect(app.reads.some((r) => r.entity === 'SchedulingTemplate')).toBeFalsy();
  });
});

test.describe('Scheduling templates — list', () => {
  test('lists each template with its renovation type and task count', async ({ page }) => {
    await openTemplates(page);
    await expect(page.getByText('Bathroom Standard')).toBeVisible();
    await expect(page.getByText('2 tasks')).toBeVisible();
    await expect(page.getByText('Kitchen Standard')).toBeVisible();
    await expect(page.getByText('0 tasks')).toBeVisible();
  });

  test('the empty editor invites a selection', async ({ page }) => {
    await openTemplates(page);
    await expect(page.getByText(/Select a template to edit, or click/)).toBeVisible();
  });

  test('selecting a template loads its tasks into the editor', async ({ page }) => {
    await openTemplates(page);
    await page.getByText('Bathroom Standard').click();
    await expect(page.getByText('Tasks (2)')).toBeVisible();
    await expect(page.getByDisplayValue('Demo')).toBeVisible();
    await expect(page.getByDisplayValue('Rough plumbing')).toBeVisible();
  });

  test('the editor button reads Save Template for an existing draft', async ({ page }) => {
    await openTemplates(page);
    await page.getByText('Bathroom Standard').click();
    await expect(page.getByRole('button', { name: 'Save Template' })).toBeVisible();
  });

  test('Duplicate copies the template into the editor unsaved', async ({ page }) => {
    await openTemplates(page);
    await page.getByRole('button', { name: 'Duplicate' }).first().click();
    await expect(page.getByDisplayValue('Bathroom Standard (Copy)')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create Template' })).toBeVisible();
  });
});

test.describe('Scheduling templates — editing tasks', () => {
  test('New Template starts empty with the default renovation type', async ({ page }) => {
    await openTemplates(page);
    await page.getByRole('button', { name: 'New Template' }).click();
    await expect(page.getByDisplayValue('New Template')).toBeVisible();
    await expect(page.getByText('Tasks (0)')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create Template' })).toBeVisible();
  });

  test('Add Task appends a one-day General task', async ({ page }) => {
    await openTemplates(page);
    await page.getByRole('button', { name: 'New Template' }).click();
    await page.getByRole('button', { name: 'Add Task' }).click();
    await expect(page.getByText('Tasks (1)')).toBeVisible();
    await expect(page.getByDisplayValue('New Task')).toBeVisible();
    await expect(page.getByText('Day 1')).toBeVisible();
  });

  test('a second task depends on the first and lands on the next day', async ({ page }) => {
    await openTemplates(page);
    await page.getByRole('button', { name: 'New Template' }).click();
    await page.getByRole('button', { name: 'Add Task' }).click();
    await page.getByRole('button', { name: 'Add Task' }).click();
    await expect(page.getByText('Tasks (2)')).toBeVisible();
    await expect(page.getByText('Day 2')).toBeVisible();
  });

  test('Same day keeps the second task on the first workday', async ({ page }) => {
    await openTemplates(page);
    await page.getByRole('button', { name: 'New Template' }).click();
    await page.getByRole('button', { name: 'Add Task' }).click();
    await page.getByRole('button', { name: 'Add Task' }).click();
    await page.getByRole('switch').nth(1).click();
    await expect(page.getByText('Day 2')).toHaveCount(0);
  });

  test('Move up reorders the tasks', async ({ page }) => {
    await openTemplates(page);
    await page.getByText('Bathroom Standard').click();
    await page.getByTitle('Move up').nth(1).click();
    const names = page.locator('input[placeholder="Task name"]');
    await expect(names.first()).toHaveValue('Rough plumbing');
    await expect(names.nth(1)).toHaveValue('Demo');
  });

  test('Move down is a no-op on the last task', async ({ page }) => {
    await openTemplates(page);
    await page.getByText('Bathroom Standard').click();
    await page.getByTitle('Move down').nth(1).click();
    const names = page.locator('input[placeholder="Task name"]');
    await expect(names.first()).toHaveValue('Demo');
  });

  test('deleting a task renumbers the rest and strips the dependency', async ({ page }) => {
    await openTemplates(page);
    await page.getByText('Bathroom Standard').click();
    await page.locator('button.text-red-500').first().click();
    await expect(page.getByText('Tasks (1)')).toBeVisible();
    await expect(page.getByText('Day 1')).toBeVisible();
    await expect(page.getByText('Depends on')).toHaveCount(0);
  });

  test('a task name edit is carried into the draft', async ({ page }) => {
    await openTemplates(page);
    await page.getByText('Bathroom Standard').click();
    await page.locator('input[placeholder="Task name"]').first().fill('Demolition');
    await expect(page.getByDisplayValue('Demolition')).toBeVisible();
  });
});

test.describe('Scheduling templates — saving', () => {
  test('a new template is created with renumbered tasks', async ({ page }) => {
    const app = await openTemplates(page);
    await page.getByRole('button', { name: 'New Template' }).click();
    await page.getByRole('button', { name: 'Add Task' }).click();
    await page.getByRole('button', { name: 'Add Task' }).click();
    await page.getByRole('button', { name: 'Create Template' }).click();
    const call = await app.waitForWrite((w) => w.entity === 'SchedulingTemplate' && w.method === 'POST');
    expect(call.body.name).toBe('New Template');
    expect(call.body.renovation_type).toBe('3PC Bathroom');
    expect(call.body.is_active).toBe(true);
    expect(call.body.tasks.map((t) => t.sequence)).toEqual([1, 2]);
  });

  test('the saved task keeps its trade and numeric duration', async ({ page }) => {
    const app = await openTemplates(page);
    await page.getByRole('button', { name: 'New Template' }).click();
    await page.getByRole('button', { name: 'Add Task' }).click();
    await page.locator('input[type="number"]').first().fill('3');
    await page.getByRole('button', { name: 'Create Template' }).click();
    const call = await app.waitForWrite((w) => w.entity === 'SchedulingTemplate' && w.method === 'POST');
    expect(call.body.tasks[0].duration_days).toBe(3);
    expect(call.body.tasks[0].trade).toBe('General');
  });

  test('an existing template is updated in place, not duplicated', async ({ page }) => {
    const app = await openTemplates(page);
    await page.getByText('Bathroom Standard').click();
    await page.getByRole('button', { name: 'Save Template' }).click();
    const call = await app.waitForWrite((w) => w.entity === 'SchedulingTemplate' && w.method === 'PUT');
    expect(call.suffix).toBe('tpl-1');
    expect(app.writes.filter((w) => w.entity === 'SchedulingTemplate' && w.method === 'POST')).toHaveLength(0);
  });

  test('the saved payload preserves the template identity and description', async ({ page }) => {
    const app = await openTemplates(page);
    await page.getByText('Bathroom Standard').click();
    await page.getByRole('button', { name: 'Save Template' }).click();
    const call = await app.waitForWrite((w) => w.entity === 'SchedulingTemplate' && w.method === 'PUT');
    expect(call.body.name).toBe('Bathroom Standard');
    expect(call.body.renovation_type).toBe('3PC Bathroom');
    expect(call.body.description).toBe('Demo then rebuild');
  });

  test('an inactive template is saved back as inactive', async ({ page }) => {
    const app = await openTemplates(page);
    await page.getByText('Kitchen Standard').click();
    await page.getByRole('button', { name: 'Save Template' }).click();
    const call = await app.waitForWrite((w) => w.entity === 'SchedulingTemplate' && w.method === 'PUT');
    expect(call.body.is_active).toBe(false);
    expect(call.body.tasks).toEqual([]);
  });

  test('a duplicated template creates a new record instead of overwriting the original', async ({ page }) => {
    const app = await openTemplates(page);
    await page.getByRole('button', { name: 'Duplicate' }).first().click();
    await page.getByRole('button', { name: 'Create Template' }).click();
    const call = await app.waitForWrite((w) => w.entity === 'SchedulingTemplate' && w.method === 'POST');
    expect(call.body.name).toBe('Bathroom Standard (Copy)');
    expect(call.body.tasks).toHaveLength(2);
    expect(app.writes.some((w) => w.entity === 'SchedulingTemplate' && w.method === 'PUT')).toBeFalsy();
  });

  test('editing a task dependency is saved on the task', async ({ page }) => {
    const app = await openTemplates(page);
    await page.getByText('Bathroom Standard').click();
    await page.getByRole('button', { name: 'Demo', exact: true }).click();
    await page.getByRole('button', { name: 'Save Template' }).click();
    const call = await app.waitForWrite((w) => w.entity === 'SchedulingTemplate' && w.method === 'PUT');
    expect(call.body.tasks[1].depends_on).toEqual(['t1']);
  });
});