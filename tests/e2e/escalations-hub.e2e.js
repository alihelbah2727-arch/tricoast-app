import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';
import { makeLead, resetIds } from './lib/fixtures.mjs';

/**
 * Escalations hub — the project escalation register and its contractor twin.
 *
 * Grounded in src/components/escalations/EscalationsPanel.jsx and
 * EscalationFormDialog.jsx:
 *  - the h1 "Escalations" with "Track and manage escalated project issues" and
 *    the "New Escalation" action;
 *  - the two-tab switch (Escalations | Contractor Issues);
 *  - the search box ("Search by title, customer or quote...") and the status
 *    chips All / Open / In Progress / Resolved / Closed;
 *  - a card per escalation showing priority, status, quote number, validity,
 *    title and customer, expanding into Issue Details (description, linked lead,
 *    investigation, escalation notes, resolution, resolved date) and an
 *    "Edit Escalation" action;
 *  - the "No escalations found" empty state;
 *  - the create/edit dialog: "New Escalation" / "Edit Escalation", the Title and
 *    Customer Name required fields, and Create Escalation disabled until both
 *    are present.
 */

const LEAD = makeLead({ id: 'led-1', lead_number: '1000', customer_name: 'Ada Old', address: '12 Birch St' });

const escalation = (o = {}) => ({
  id: 'esc1',
  title: 'Tile delay on Birch St',
  customer_name: 'Ada Old',
  status: 'Open',
  priority: 'High',
  description: 'Tiles short by 40 sqft at delivery.',
  investigation: 'Supplier backorder confirmed with the vendor.',
  escalation_notes: 'Raised with the store manager.',
  resolution: '',
  date_raised: '2026-11-01',
  validity: 'Valid',
  linked_lead_id: 'led-1',
  quote_number: 'TC-1001',
  created_date: '2026-11-01T10:00:00Z',
  ...o,
});

const ESCALATIONS = () => [
  escalation(),
  escalation({
    id: 'esc2',
    title: 'Signed contract never uploaded',
    customer_name: 'Bob New',
    status: 'Resolved',
    priority: 'Medium',
    description: 'Customer signed but the PDF was missing.',
    investigation: 'Emailed the customer for a copy.',
    escalation_notes: '',
    resolution: 'Signed copy received and filed.',
    resolution_notes: 'Copy received on 5 Nov.',
    date_resolved: '2026-11-05',
    linked_lead_id: '',
    quote_number: '',
    created_date: '2026-11-02T10:00:00Z',
  }),
];

async function openEscalations(page, escalations = ESCALATIONS()) {
  const app = await mockApp(page, {
    leads: [LEAD],
    db: { Escalation: escalations },
  });
  await app.open('/escalations');
  await expect(page.getByRole('heading', { name: 'Escalations', level: 1 })).toBeVisible();
  return app;
}

test.beforeEach(() => resetIds());

test.describe('escalations hub — register', () => {
  test('names the register and offers a new escalation', async ({ page }) => {
    await openEscalations(page);
    await expect(page.getByText('Track and manage escalated project issues')).toBeVisible();
    await expect(page.getByRole('button', { name: /New Escalation/ })).toBeVisible();
  });

  test('an empty register says so', async ({ page }) => {
    await openEscalations(page, []);
    await expect(page.getByText('No escalations found')).toBeVisible();
  });

  test('lists each escalation with its title, customer, priority and status', async ({ page }) => {
    await openEscalations(page);
    await expect(page.getByText('Tile delay on Birch St')).toBeVisible();
    await expect(page.getByText('Ada Old')).toBeVisible();
    await expect(page.getByText('High', { exact: true })).toBeVisible();
    await expect(page.getByText('Open', { exact: true })).toBeVisible();
  });

  test('a status chip narrows the register', async ({ page }) => {
    await openEscalations(page);
    await page.getByRole('button', { name: 'Resolved', exact: true }).click();
    await expect(page.getByText('Signed contract never uploaded')).toBeVisible();
    await expect(page.getByText('Tile delay on Birch St')).toHaveCount(0);
  });

  test('search narrows by customer', async ({ page }) => {
    await openEscalations(page);
    await page.getByPlaceholder('Search by title, customer or quote...').fill('Bob');
    await expect(page.getByText('Signed contract never uploaded')).toBeVisible();
    await expect(page.getByText('Tile delay on Birch St')).toHaveCount(0);
  });

  test('expanding a card shows the investigation and the edit action', async ({ page }) => {
    await openEscalations(page);
    await page.getByText('Tile delay on Birch St').click();
    await expect(page.getByText('Issue Details')).toBeVisible();
    await expect(page.getByText('Investigation')).toBeVisible();
    await expect(page.getByText('Supplier backorder confirmed with the vendor.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit Escalation' })).toBeVisible();
  });

  test('an expanded escalation names the lead it came from', async ({ page }) => {
    await openEscalations(page);
    await page.getByText('Tile delay on Birch St').click();
    await expect(page.getByText('#1000')).toBeVisible();
    await expect(page.getByText('12 Birch St')).toBeVisible();
  });

  test('the contractor issues tab leaves the escalation register', async ({ page }) => {
    await openEscalations(page);
    await page.getByRole('button', { name: /Contractor Issues/ }).click();
    await expect(page.getByPlaceholder('Search by title, customer or quote...')).toHaveCount(0);
  });
});

test.describe('escalations hub — form', () => {
  test('editing an escalation opens the dialog prefilled', async ({ page }) => {
    await openEscalations(page);
    await page.getByText('Tile delay on Birch St').click();
    await page.getByRole('button', { name: 'Edit Escalation' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Edit Escalation')).toBeVisible();
    await expect(dialog.getByPlaceholder('Short description of the issue')).toHaveValue('Tile delay on Birch St');
    await expect(dialog.getByPlaceholder('Customer name')).toHaveValue('Ada Old');
  });

  test('a new escalation cannot be saved without a title and a customer', async ({ page }) => {
    await openEscalations(page);
    await page.getByRole('button', { name: /New Escalation/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('New Escalation')).toBeVisible();
    const create = dialog.getByRole('button', { name: 'Create Escalation' });
    await expect(create).toBeDisabled();
    await dialog.getByPlaceholder('Short description of the issue').fill('Missing permit');
    await expect(create).toBeDisabled();
    await dialog.getByPlaceholder('Customer name').fill('New Customer');
    await expect(create).toBeEnabled();
  });
});