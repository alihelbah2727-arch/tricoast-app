import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Subcontractor portal — critical workflows (Phase 2 area 7).
 *
 * Fully mocked. Loads the Contractor Dashboard as a contractor-role user, seeds
 * one sold job assigned to that contractor via ServiceLineItem.assigned_contractor_name,
 * and confirms the portal surfaces the assignment, the KPI strip, and the Accept
 * action — which writes the acceptance back to the quote. No production record
 * is read or written.
 */

const contractorUser = {
  id: 'c1',
  email: 'pat@example.invalid',
  full_name: 'Pat Contractor',
  role: 'contractor',
  passcode_verified: true,
  region: 'Ontario',
};

const job = {
  id: 'q1',
  customer_name: 'Jordan Client',
  customer_address: '12 Site Ave',
  quote_number: 'TC-CON-1',
  renovation_type: '3PC Bathroom',
  status: 'Sold',
  is_active: true,
  is_deleted: false,
  region: 'Ontario',
  sales_rep_name: 'Rep',
  sales_rep_email: 'rep@example.invalid',
  store_number: '7001',
  trade_contractors: {},
  job_accepted_by_contractor: false,
  total: 5000,
  created_date: '2026-10-01T01:00:00Z',
  updated_date: '2026-10-20T01:00:00Z',
};

const fixtures = {
  user: contractorUser,
  quotes: [job],
  subcontractors: [{ id: 'sub1', name: 'Pat Contractor', email: 'pat@example.invalid', trades: ['Plumbing'] }],
  serviceLineItems: [
    {
      id: 'sl1',
      quote_id: 'q1',
      assigned_contractor_name: 'Pat Contractor',
      service_type: 'Plumbing',
      line_item_name: 'Rough-in',
      quantity: 1,
      unit_price: 1000,
      total_price: 1000,
      is_optional: false,
    },
  ],
  materialLineItems: [
    { id: 'ml1', quote_id: 'q1', material: 'Pipe', sku: 'P1', quantity: 2, unit_price: 50, is_required: true, received_on_site: false },
  ],
  quoteAttachments: [],
  quoteReports: [],
  scheduleTasks: [],
  emailLogs: [],
};

test('the contractor portal surfaces the assigned sold job and the Accept action', async ({ page }) => {
  const f = await mockApp(page, fixtures);
  await f.open('/contractor-dashboard');

  await expect(page.getByRole('heading', { name: 'My Assigned Work' })).toBeVisible();
  await expect(page.getByText('Jordan Client')).toBeVisible();
  // KPI strip: one assigned job, not yet accepted.
  await expect(page.locator('text=Not Yet Accepted')).toBeVisible();
  await expect.poll(() => f.reads.filter((r) => r.entity === 'Quote' && r.suffix === '' && r.q && r.q.status && r.q.status.$in).length).toBeGreaterThan(0);

  // Accept the job → writes the acceptance back to the quote.
  await page.getByRole('button', { name: 'Accept Job', exact: true }).click();
  await expect.poll(
    () => f.writes.filter((w) => w.entity === 'Quote' && w.suffix === 'q1' && w.method === 'PUT' && w.body && w.body.job_accepted_by_contractor === true).length,
  ).toBe(1);
  expect(f.errors).toEqual([]);
});

test('a contractor with no assignments sees the empty state, not an error', async ({ page }) => {
  const f = await mockApp(page, { ...fixtures, quotes: [], serviceLineItems: [] });
  await f.open('/contractor-dashboard');
  await expect(page.getByRole('heading', { name: 'My Assigned Work' })).toBeVisible();
  await expect(page.getByText(/No .* jobs/)).toBeVisible();
  expect(f.errors).toEqual([]);
});