import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Document Templates — the HR/onboarding template library.
 *
 * Grounded in src/pages/DocumentTemplates.jsx:
 *  - the h1 "Document Templates", the helper line and the "New Template" button;
 *  - four category stat cards (the first four CATEGORIES) whose count is
 *    templates.filter(category).length and whose click toggles the category
 *    filter;
 *  - the search box (title OR description) and the category Select;
 *  - templates grouped under a category badge with a "<n> template(s)" line,
 *    and only when is_active !== false;
 *  - each card's description, the amber "Instructions" block, the attached file
 *    link (file_name) and the stripped content excerpt;
 *  - the "No templates found" empty state;
 *  - the create/edit dialog: Title * and Category * are required before the
 *    Create/Save button enables, and saving POSTs or PUTs DocumentTemplate.
 */

const template = (o = {}) => ({
  id: 'dt1',
  title: 'Subcontractor NDA',
  category: 'NDA',
  description: 'Mutual NDA signed before site access',
  instructions: 'Fill in the contractor name on page 2 before sending',
  content: '<p>This agreement is made between the parties below.</p>',
  is_active: true,
  created_date: '2026-11-01T10:00:00Z',
  ...o,
});

const TEMPLATES = () => [
  template(),
  template({
    id: 'dt2',
    title: 'Backcheck Consent',
    category: 'Backcheck',
    description: 'Background check authorisation',
    instructions: '',
    content: '',
    created_date: '2026-11-02T10:00:00Z',
  }),
  template({
    id: 'dt3',
    title: 'Welcome Letter 2026',
    category: 'Welcome Letter',
    description: '',
    instructions: '',
    content: '',
    created_date: '2026-11-03T10:00:00Z',
  }),
  template({
    id: 'dt4',
    title: 'Retired Safety Policy',
    category: 'Compliance',
    is_active: false,
    created_date: '2026-10-01T10:00:00Z',
  }),
];

async function openTemplates(page, rows = TEMPLATES()) {
  const app = await mockApp(page, { db: { DocumentTemplate: rows } });
  await app.open('/document-templates');
  await expect(page.getByRole('heading', { name: 'Document Templates', level: 1 })).toBeVisible();
  return app;
}

test.describe('document templates — library', () => {
  test('names the library and what it holds', async ({ page }) => {
    await openTemplates(page);
    await expect(page.getByText('Onboarding documents, NDAs, training materials and more')).toBeVisible();
    await expect(page.getByRole('button', { name: /New Template/ })).toBeVisible();
  });

  test('groups a template under its category with a count', async ({ page }) => {
    await openTemplates(page);
    await expect(page.getByText('Subcontractor NDA')).toBeVisible();
    await expect(page.getByText('1 template', { exact: true }).first()).toBeVisible();
  });

  test('shows the template description and its admin instructions', async ({ page }) => {
    await openTemplates(page);
    await expect(page.getByText('Mutual NDA signed before site access')).toBeVisible();
    await expect(page.getByText('Instructions')).toBeVisible();
    await expect(page.getByText('Fill in the contractor name on page 2 before sending')).toBeVisible();
  });

  test('links the attached document by its file name', async ({ page }) => {
    await openTemplates(page, [template({ file_url: 'http://127.0.0.1:4174/files/nda.pdf', file_name: 'nda.pdf' })]);
    const link = page.getByRole('link', { name: 'nda.pdf' });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', 'http://127.0.0.1:4174/files/nda.pdf');
  });

  test('shows an excerpt of the email body without its tags', async ({ page }) => {
    await openTemplates(page);
    await expect(page.getByText(/This agreement is made between the parties below/)).toBeVisible();
    await expect(page.getByText(/<p>/)).toHaveCount(0);
  });

  test('keeps inactive templates out of the library', async ({ page }) => {
    await openTemplates(page);
    await expect(page.getByText('Retired Safety Policy')).toHaveCount(0);
  });

  test('an empty library explains how to start', async ({ page }) => {
    await openTemplates(page, []);
    await expect(page.getByText('No templates found')).toBeVisible();
    await expect(page.getByText('Create your first document template to get started.')).toBeVisible();
  });

  test('search narrows the library to a matching title', async ({ page }) => {
    await openTemplates(page);
    await page.getByPlaceholder('Search templates...').fill('Backcheck');
    await expect(page.getByText('Backcheck Consent')).toBeVisible();
    await expect(page.getByText('Subcontractor NDA')).toHaveCount(0);
  });

  test('search also matches the description', async ({ page }) => {
    await openTemplates(page);
    await page.getByPlaceholder('Search templates...').fill('site access');
    await expect(page.getByText('Subcontractor NDA')).toBeVisible();
    await expect(page.getByText('Welcome Letter 2026')).toHaveCount(0);
  });

  test('the category filter narrows the library', async ({ page }) => {
    await openTemplates(page);
    await page.getByText('All Categories').first().click();
    await page.getByRole('option', { name: 'Backcheck' }).click();
    await expect(page.getByText('Backcheck Consent')).toBeVisible();
    await expect(page.getByText('Subcontractor NDA')).toHaveCount(0);
  });

  test('a category stat card applies and clears the same filter', async ({ page }) => {
    await openTemplates(page);
    await page.getByText('NDA', { exact: true }).first().click();
    await expect(page.getByText('Backcheck Consent')).toHaveCount(0);
    await page.getByText('NDA', { exact: true }).first().click();
    await expect(page.getByText('Backcheck Consent')).toBeVisible();
  });
});

test.describe('document templates — authoring', () => {
  test('New Template opens the authoring dialog with required fields', async ({ page }) => {
    await openTemplates(page);
    await page.getByRole('button', { name: /New Template/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('New Document Template')).toBeVisible();
    await expect(dialog.getByText('Title *')).toBeVisible();
    await expect(dialog.getByText('Category *')).toBeVisible();
    await expect(dialog.getByPlaceholder('e.g. Subcontractor NDA Agreement')).toBeVisible();
  });

  test('a template cannot be created without a title and a category', async ({ page }) => {
    const app = await openTemplates(page);
    await page.getByRole('button', { name: /New Template/ }).click();
    const dialog = page.getByRole('dialog');
    const create = dialog.getByRole('button', { name: 'Create Template' });
    await expect(create).toBeDisabled();

    await dialog.getByPlaceholder('e.g. Subcontractor NDA Agreement').fill('Toolbox Talk Sign-off');
    await expect(create).toBeDisabled();

    await dialog.getByText('Select category').click();
    await page.getByRole('option', { name: 'Compliance' }).click();
    await expect(create).toBeEnabled();

    await create.click();
    const write = await app.waitForWrite((w) => w.entity === 'DocumentTemplate' && w.method === 'POST');
    expect(write.body.title).toBe('Toolbox Talk Sign-off');
    expect(write.body.category).toBe('Compliance');
  });

  test('editing a template opens it prefilled and saves the change', async ({ page }) => {
    const app = await openTemplates(page);
    const card = page.getByText('Subcontractor NDA').locator('xpath=ancestor::div[contains(@class,"group")][1]');
    await card.getByRole('button').first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Edit Template')).toBeVisible();
    const title = dialog.getByPlaceholder('e.g. Subcontractor NDA Agreement');
    await expect(title).toHaveValue('Subcontractor NDA');
    await title.fill('Subcontractor NDA v2');
    await dialog.getByRole('button', { name: 'Save Changes' }).click();
    const write = await app.waitForWrite((w) => w.entity === 'DocumentTemplate' && w.method === 'PUT');
    expect(write.body.title).toBe('Subcontractor NDA v2');
  });
});