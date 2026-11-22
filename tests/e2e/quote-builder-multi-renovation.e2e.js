import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Quote Builder — several renovation types on ONE quote (regression).
 *
 * A quote keeps one Quote record, one customer, one contract and one job; adding
 * a second renovation type only adds a labelled section whose line items carry
 * that section's id. This file pins that contract end to end:
 *
 *   - every saved section of the quote is shown with its own renovation type
 *   - "Add Renovation Type" creates a second section on the SAME quote and makes
 *     it the section being edited
 *   - a save writes every section against the one quote record and never
 *     re-creates a section that already exists (no duplicate sections)
 *   - each section's service and material lines leave the save with their own
 *     section_id / section_name, never the other section's
 *   - selecting a section scopes the services editor to that section
 *
 * Fully mocked: no production record is read or written.
 */

const Q = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const MAIN = 's-main';
const KITCHEN = 's-kitchen';

const quote = (extra = {}) => ({
  id: Q,
  customer_name: 'Multi Reno Fixture',
  customer_email: 'multi@example.invalid',
  customer_phone: '4165550100',
  quote_number: 'TC-MULTI-1',
  renovation_type: '3PC Bathroom',
  status: 'New',
  is_active: true,
  region: 'Ontario',
  sales_rep_name: 'Fixture Admin',
  sales_rep_email: 'fixture@example.invalid',
  store_number: '7001',
  store_name: 'Fixture Store',
  quote_date: '2026-11-10',
  created_date: '2026-11-10T01:00:00Z',
  tax_rate: 13,
  ...extra,
});

const report = { id: 'r1', quote_id: Q, site_visit_date: '2026-11-08', p3_verified: false };

const section = (sectionId, renovationType, name, sortOrder) => ({
  id: 'rec-' + sectionId,
  quote_id: Q,
  section_id: sectionId,
  renovation_type: renovationType,
  name,
  sort_order: sortOrder,
  is_collapsed: false,
});

const MAIN_SECTION = section(MAIN, '3PC Bathroom', 'Main Bathroom', 0);
const KITCHEN_SECTION = section(KITCHEN, 'Full Kitchen Renovation', 'Kitchen', 1);

// No `service_number`: the renovation-type check only judges lines that came from
// the catalog, and this fixture builds its lines by hand.
const svc = (id, sectionId, name) => ({
  id,
  quote_id: Q,
  section_id: sectionId,
  line_item_name: name,
  service_type: 'Plumbing',
  quantity: 1,
  unit_price: 500,
  total_price: 500,
  is_optional: false,
  approval_status: 'Approved',
});

const mat = (id, sectionId, name) => ({
  id,
  quote_id: Q,
  section_id: sectionId,
  material: name,
  quantity: 1,
  unit_price: 100,
  total_price: 100,
  is_optional: false,
});

const panel = (page) => page.getByTestId('renovation-sections');
const servicesCard = (page) => page.locator('[data-tour="services-section"]');

/** Add one renovation type through the real dialog, exactly as a user would. */
async function addRenovationType(page, type) {
  const dialog = page.getByRole('dialog');
  await page.getByTestId('add-renovation-type').first().click();
  await expect(dialog.getByText('Add renovation type')).toBeVisible();
  await dialog.getByRole('combobox').click();
  await page.getByRole('option', { name: type, exact: true }).click();
  await dialog.getByRole('button', { name: 'Add section' }).click();
  await expect(dialog).toBeHidden();
}

test.describe('Quote Builder — multiple renovation types', () => {
  test('shows every section of the quote with its own renovation type', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      quoteReports: [report],
      serviceLineItems: [svc('sv1', MAIN, 'Tub rough-in'), svc('sv2', KITCHEN, 'Cabinet install')],
      db: { QuoteSection: [MAIN_SECTION, KITCHEN_SECTION] },
    });
    await f.open('/quote/' + Q);

    await expect(panel(page)).toContainText('2 sections');

    const cards = panel(page).locator('[data-section-id]');
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0)).toHaveAttribute('data-section-id', MAIN);
    await expect(cards.nth(1)).toHaveAttribute('data-section-id', KITCHEN);

    // Each card names its section AND the renovation type it was built for.
    await expect(cards.nth(0)).toContainText('Main Bathroom');
    await expect(cards.nth(0)).toContainText('3PC Bathroom');
    await expect(cards.nth(1)).toContainText('Kitchen');
    await expect(cards.nth(1)).toContainText('Full Kitchen Renovation');
    expect(f.errors).toEqual([]);
  });

  test('adding a renovation type adds a second section to the same quote', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      quoteReports: [report],
      serviceLineItems: [svc('sv1', MAIN, 'Tub rough-in')],
      db: { QuoteSection: [MAIN_SECTION] },
    });
    await f.open('/quote/' + Q);

    await expect(panel(page)).toContainText('1 section ·');

    await addRenovationType(page, 'Full Kitchen Renovation');

    await expect(panel(page)).toContainText('2 sections');
    const cards = panel(page).locator('[data-section-id]');
    await expect(cards).toHaveCount(2);
    // The existing section kept its type, the new one carries the new type.
    await expect(cards.nth(0)).toContainText('Main Bathroom');
    await expect(cards.nth(1)).toContainText('Full Kitchen Renovation');

    // The new section is the one being edited, so the editors below follow it.
    await expect(servicesCard(page)).toContainText('Full Kitchen Renovation');
    expect(f.errors).toEqual([]);
  });

  test('saving writes both sections onto the one quote and never duplicates a section', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      quoteReports: [report],
      serviceLineItems: [svc('sv1', MAIN, 'Tub rough-in')],
      db: { QuoteSection: [MAIN_SECTION] },
    });
    await f.open('/quote/' + Q);

    await addRenovationType(page, 'Full Kitchen Renovation');
    await page.locator('[data-tour="save-quote-btn"]').click();
    await f.waitForWrite((w) => w.entity === 'QuoteSection' && w.method === 'POST');

    const sectionWrites = f.writes.filter(
      (w) => w.entity === 'QuoteSection' && (w.method === 'POST' || w.method === 'PUT'),
    );
    expect(sectionWrites.length).toBeGreaterThanOrEqual(2);

    // Every section record belongs to the SAME quote.
    for (const w of sectionWrites) expect(w.body.quote_id).toBe(Q);

    // The new section is created once, with its own renovation type…
    const created = sectionWrites.filter((w) => w.method === 'POST');
    expect(new Set(created.map((w) => w.body.section_id)).size).toBe(1);
    expect(created[0].body.renovation_type).toBe('Full Kitchen Renovation');

    // …while the existing one is updated in place, keeping its identity.
    const updated = sectionWrites.find((w) => w.method === 'PUT');
    expect(updated.suffix).toBe('rec-' + MAIN);
    expect(updated.body.section_id).toBe(MAIN);
    expect(updated.body.renovation_type).toBe('3PC Bathroom');

    // The quote itself is never split: only the one quote record is written.
    const quoteWrites = f.writes.filter((w) => w.entity === 'Quote' && w.method === 'PUT');
    expect(quoteWrites.length).toBeGreaterThan(0);
    for (const w of quoteWrites) expect(w.suffix).toBe(Q);
    expect(f.errors).toEqual([]);
  });

  test('each section keeps its own services and materials when the quote saves', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      quoteReports: [report],
      serviceLineItems: [svc('sv1', MAIN, 'Tub rough-in'), svc('sv2', KITCHEN, 'Cabinet install')],
      materialLineItems: [mat('mt1', MAIN, 'Vanity'), mat('mt2', KITCHEN, 'Countertop')],
      db: { QuoteSection: [MAIN_SECTION, KITCHEN_SECTION] },
    });
    await f.open('/quote/' + Q);

    await page.locator('[data-tour="save-quote-btn"]').click();
    const call = await f.waitForWrite((w) => w.fn === 'saveQuoteLineItems');
    const body = call.body;

    const services = Object.fromEntries((body.services || []).map((r) => [r.line_item_name, r]));
    expect(services['Tub rough-in'].section_id).toBe(MAIN);
    expect(services['Tub rough-in'].section_name).toBe('Main Bathroom');
    expect(services['Cabinet install'].section_id).toBe(KITCHEN);
    expect(services['Cabinet install'].section_name).toBe('Kitchen');
    expect(new Set((body.services || []).map((r) => r.section_id)).size).toBe(2);

    const materials = Object.fromEntries((body.materials || []).map((r) => [r.material, r]));
    expect(materials.Vanity.section_id).toBe(MAIN);
    expect(materials.Countertop.section_id).toBe(KITCHEN);
    expect(new Set((body.materials || []).map((r) => r.section_id)).size).toBe(2);
    expect(f.errors).toEqual([]);
  });

  test('selecting a section scopes the services editor to that section', async ({ page }) => {
    const f = await mockApp(page, {
      quotes: [quote()],
      quoteReports: [report],
      serviceLineItems: [svc('sv1', MAIN, 'Tub rough-in'), svc('sv2', KITCHEN, 'Cabinet install')],
      db: { QuoteSection: [MAIN_SECTION, KITCHEN_SECTION] },
    });
    await f.open('/quote/' + Q);

    // The first section is the one being edited when the builder opens.
    await expect(servicesCard(page)).toContainText('Main Bathroom');

    await page.locator(`[data-section-id="${KITCHEN}"] button`).nth(1).click();

    await expect(servicesCard(page)).toContainText('Kitchen');
    await expect(servicesCard(page)).not.toContainText('Main Bathroom');
    expect(f.errors).toEqual([]);
  });
});