import { test, expect } from '@playwright/test';
import { mockApp } from './lib/mockApp.mjs';

/**
 * Quote lifecycle — archive / trash / reactivate UI (Phase 2 area 2).
 *
 * Fully mocked. Drives the Quotes dashboard's Auto-Archived tab: opens it,
 * confirms the server-side filter asked for lifecycle_state=archived, sees the
 * archived row, and reacts it — confirming the reactivateQuote function is
 * invoked with the right quote id. The lifecycle *rules* themselves are covered
 * by tests/quoteLifecycle.test.js; this covers the user-facing flow. No
 * production record is read or written.
 */

const archived = {
  id: 'arch1',
  customer_name: 'Archived Client',
  customer_email: 'archived@example.invalid',
  quote_number: 'TC-ARCH-1',
  renovation_type: '3PC Bathroom',
  status: 'New',
  is_active: true,
  is_deleted: false,
  region: 'Ontario',
  sales_rep_name: 'Fixture Admin',
  sales_rep_email: 'fixture@example.invalid',
  store_number: '7001',
  lifecycle_state: 'archived',
  lifecycle_archived_at: '2026-08-20T02:00:00Z',
  lifecycle_archived_by: 'system',
  total: 1130,
  created_date: '2026-07-01T01:00:00Z',
  updated_date: '2026-08-20T02:00:00Z',
};
const active = {
  id: 'act1',
  customer_name: 'Active Client',
  quote_number: 'TC-ACT-1',
  renovation_type: 'Full Kitchen Renovation',
  status: 'Sent',
  is_active: true,
  is_deleted: false,
  region: 'Ontario',
  sales_rep_name: 'Fixture Admin',
  sales_rep_email: 'fixture@example.invalid',
  store_number: '7001',
  total: 5000,
  created_date: '2026-10-01T01:00:00Z',
  updated_date: '2026-10-20T01:00:00Z',
};

test('the Auto-Archived tab loads only archived quotes via a server-side lifecycle filter', async ({ page }) => {
  const f = await mockApp(page, { quotes: [active, archived] });
  await f.open('/quotes');

  // The main active list must exclude the archived quote.
  await expect(page.getByRole('button', { name: /Auto-Archived/ })).toBeVisible();
  await expect.poll(() => f.reads.filter((r) => r.entity === 'Quote' && r.suffix === 'v2/list').length).toBeGreaterThan(0);
  const activeRead = f.reads.find((r) => r.entity === 'Quote' && r.suffix === 'v2/list');
  expect(activeRead.q.lifecycle_state).toEqual({ $nin: ['archived', 'trashed'] });

  await page.getByRole('button', { name: /Auto-Archived/ }).click();
  await expect(page.getByRole('heading', { name: 'Auto-Archived (60 days unsold)' })).toBeVisible();
  await expect(page.getByText('Archived Client')).toBeVisible();

  // The tab queried with lifecycle_state = archived (cursor page form).
  await expect.poll(() => f.reads.filter((r) => r.entity === 'Quote' && r.suffix === 'v2/list' && r.q && r.q.lifecycle_state === 'archived').length).toBeGreaterThan(0);
  await expect.poll(() => f.reads.filter((r) => r.entity === 'Quote' && r.suffix === 'count' && r.q && r.q.lifecycle_state === 'archived').length).toBeGreaterThan(0);
  expect(f.errors).toEqual([]);
});

test('reactivating an archived quote calls reactivateQuote with the quote id', async ({ page }) => {
  const f = await mockApp(page, { quotes: [active, archived] });
  await f.open('/quotes');
  await page.getByRole('button', { name: /Auto-Archived/ }).click();
  await expect(page.getByText('Archived Client')).toBeVisible();

  await page.getByRole('button', { name: 'Reactivate' }).click();
  await expect(page.getByText('Reactivate this quote?')).toBeVisible();
  await page.getByRole('button', { name: 'Reactivate Quote' }).click();

  await expect.poll(
    () => f.writes.filter((w) => w.fn === 'reactivateQuote' && w.body && w.body.quote_id === 'arch1').length,
  ).toBe(1);
  expect(f.errors).toEqual([]);
});