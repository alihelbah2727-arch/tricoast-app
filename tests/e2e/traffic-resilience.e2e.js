import { test, expect } from '@playwright/test';
import { CACHE_VERSION } from '../../src/lib/cacheVersion.js';

// Entire API is mocked. These checks consume ZERO production entity reads.
const APP = '69ebcaa8425be0da00726f40';
const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const user = { id: 'cccccccccccccccccccccccc', email: 'fixture@example.invalid', full_name: 'Fixture Admin', role: 'admin', passcode_verified: true, region: 'Ontario', first_sign_in_date: '2026-01-01' };
const quote = (id, name) => ({
  id, customer_name: name, customer_email: name.toLowerCase() + '@example.invalid',
  customer_phone: '4165550100', customer_id: 'dddddddddddddddddddddddd',
  quote_number: id === A ? 'TC-FIX-A' : 'TC-FIX-B', renovation_type: '3PC Bathroom',
  status: 'New', is_active: true, region: 'Ontario', sales_rep_name: user.full_name,
  sales_rep_email: user.email, store_number: '7001', lead_id: 'eeeeeeeeeeeeeeeeeeeeeeee',
  quote_date: '2026-10-23', created_date: '2026-10-23T01:00:00Z',
  updated_date: '2026-10-23T01:00:00Z', tax_rate: 13, subtotal: 1000, total: 1130,
});
async function setup(page) {
  const db = { [A]: quote(A, 'Alice'), [B]: quote(B, 'Bob') };
  const reads = [], writes = [], errors = [];
  const controls = { failQuoteReads: 0, failQuoteWrites: 0, delayB: 0 };
  page.on('pageerror', e => { errors.push(e.message); console.log('BROWSER_ERROR', e.message); });

  await page.addInitScript((v) => { sessionStorage.setItem('vite_cache_version', v); }, CACHE_VERSION);
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const json = (body, status = 200, headers = {}) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers });
    if (url.pathname.includes('public-settings')) return json({ id: APP, public_settings: {} });
    if (url.pathname.endsWith('/User/me')) return json(user);
    const match = url.pathname.match(/entities\/([^/]+)(?:\/(.*))?/);
    if (match) {
      const [, entity, suffix = ''] = match;
      const q = JSON.parse(url.searchParams.get('q') || '{}');
      if (req.method() !== 'GET' && suffix !== 'aggregate') {
        writes.push({ entity, suffix, body: req.postDataJSON() });
        if (entity === 'Quote' && db[suffix] && controls.failQuoteWrites-- > 0) return json({ error: 'traffic volume limit exceeded' }, 429);
        if (entity === 'Quote' && db[suffix]) Object.assign(db[suffix], req.postDataJSON());
        return json(db[suffix] || { id: suffix || 'fixture-created', ...req.postDataJSON() });
      }
      reads.push({ entity, suffix, q, at: Date.now() });
      if (entity === 'Quote' && db[suffix]) {
        if (controls.failQuoteReads-- > 0) return json({ error: 'app entity traffic volume limit exceeded; retry after 1 seconds' }, 429, { 'retry-after': '1' });
        if (suffix === B && controls.delayB) await new Promise(r => setTimeout(r, controls.delayB));
        return json(db[suffix]);
      }
      if (entity === 'Lead' && suffix) return json({ id: suffix, source: 'Home Depot', booking_id: 'FIX-LEAD' });
      if (suffix === 'count') return json({ count: entity === 'Quote' ? 2 : 0 });
      if (suffix === 'aggregate') return json({ rows: [], truncated: false });
      let rows = [];
      if (entity === 'Quote') rows = q.parent_quote_id ? [] : Object.values(db);
      if (entity === 'ServiceLineItem') rows = [{ id: 'service-' + q.quote_id, quote_id: q.quote_id, service_type: 'Custom', line_item_name: 'Fixture service', description: 'Fixture work', quantity: 1, unit_price: 1000, total_price: 1000, is_optional: false, approval_status: 'Approved' }];
      if (entity === 'QuoteReport') rows = [{ id: 'report-' + q.quote_id, quote_id: q.quote_id, site_visit_date: '2026-10-23' }];
      if (entity === 'Customer') rows = [{ id: 'dddddddddddddddddddddddd', name: 'Alice', email: 'alice@example.invalid' }];
      if (entity === 'StoreCatalog') rows = [{ id: 'store', store_number: '7001', store_name: 'Fixture Store' }];
      return json(suffix === 'v2/list' ? { items: rows, has_more: false, next_cursor: null } : rows);
    }
    if (url.pathname.includes('/functions/')) {
      const fn = url.pathname.split('/functions/')[1];
      if (req.method() === 'POST') writes.push({ fn, body: req.postDataJSON() });
      if (fn === 'listAllUsers') return json({ users: [user] });
      if (fn === 'saveQuoteLineItems') {
        const body = req.postDataJSON();
        return json({ success: true, savedServices: (body.services || []).map((s, i) => ({ ...s, id: 'saved-service-' + i })), savedMaterials: body.materials || [] });
      }
      return json({});
    }
    return json({});
  });
  const open = id => page.goto('/quote/' + id + '?app_id=' + APP + '&access_token=fixture&app_base_url=http://127.0.0.1:4174');
  const navigate = id => page.evaluate(id => {
    history.pushState({}, '', '/quote/' + id); dispatchEvent(new PopStateEvent('popstate'));
  }, id);
  return { reads, writes, errors, controls, db, open, navigate };
}
const email = page => page.locator('[data-tour="customer-section"] input[type="email"]');
test('opens, closes and reopens without customer-list or hidden history reads', async ({ page }) => {
  const f = await setup(page); await f.open(A);
  await expect(email(page)).toHaveValue('alice@example.invalid');
  await expect(page.getByText('Fixture service', { exact: false }).first()).toBeVisible();
  expect(f.reads.filter(r => r.entity === 'Customer')).toHaveLength(0);
  expect(f.reads.filter(r => ['QuoteVersion', 'QuoteActivityLog'].includes(r.entity))).toHaveLength(0);
  await expect.poll(() => page.evaluate(() => window.__tricoastRequests().inFlight)).toBe(0);
  console.log('INITIAL_QUOTE_READ_COUNT', f.reads.length);
  expect(f.reads.filter(r => r.entity === 'Services' && r.suffix === '')).toHaveLength(0);
  await f.navigate(B); await expect(email(page)).toHaveValue('bob@example.invalid');
  await f.navigate(A); await expect(email(page)).toHaveValue('alice@example.invalid');
  expect(f.reads.filter(r => r.entity === 'Quote' && r.suffix === A)).toHaveLength(1);
  expect(f.errors).toEqual([]);
  console.log('QUOTE_OPEN_READS', JSON.stringify(f.reads.map(({ entity, suffix }) => ({ entity, suffix }))));
});
test('quick quote switch never shows the previous customer while loading', async ({ page }) => {
  const f = await setup(page); await f.open(A); await expect(email(page)).toHaveValue('alice@example.invalid');
  f.controls.delayB = 1200; await f.navigate(B);
  await expect(email(page)).not.toBeVisible();
  await f.navigate(A); await expect(email(page)).toHaveValue('alice@example.invalid');
  await page.waitForTimeout(1400);
  await expect(email(page)).toHaveValue('alice@example.invalid');
  expect(f.errors).toEqual([]);
});
test('initial SDK 429 recovers automatically with no manual click', async ({ page }) => {
  const f = await setup(page); f.controls.failQuoteReads = 1; await f.open(A);
  await expect(email(page)).toHaveValue('alice@example.invalid', { timeout: 15000 });
  const attempts = f.reads.filter(r => r.entity === 'Quote' && r.suffix === A);
  expect(attempts).toHaveLength(2);
  expect(attempts[1].at - attempts[0].at).toBeGreaterThanOrEqual(1000);
  expect(f.errors).toEqual([]);
});
test('edits save once after detail reads complete', async ({ page }) => {
  const f = await setup(page); await f.open(A);
  await expect(email(page)).toHaveValue('alice@example.invalid');
  await expect(page.getByText('Fixture service', { exact: false }).first()).toBeVisible();
  await expect(page.getByText('1,130.00', { exact: true }).first()).toBeVisible();
  await email(page).fill('edited@example.invalid');
  await page.locator('[data-tour="save-quote-btn"]').click();
  await expect.poll(() => f.writes.filter(w => w.entity === 'Quote' && w.suffix === A && w.body.customer_email === 'edited@example.invalid').length).toBe(1);
  expect(f.errors).toEqual([]);
});

test('communication is fetched only when opened', async ({ page }) => {
  const f = await setup(page); await f.open(A);
  await expect(email(page)).toHaveValue('alice@example.invalid');
  await expect.poll(() => page.evaluate(() => window.__tricoastRequests().inFlight)).toBe(0);
  expect(f.reads.filter(r => r.entity === 'EmailLog' && !r.q.direction)).toHaveLength(0);
  await page.getByRole('button', { name: 'Open communication', exact: true }).click();
  await expect.poll(() => f.reads.filter(r => r.entity === 'EmailLog' && !r.q.direction).length).toBeGreaterThan(0);
});
test('a background quote 429 keeps the edited customer visible', async ({ page }) => {
  const f = await setup(page); await f.open(A);
  await expect(email(page)).toHaveValue('alice@example.invalid');
  await expect.poll(() => page.evaluate(() => window.__tricoastRequests().inFlight)).toBe(0);
  f.controls.failQuoteReads = 1;
  await email(page).fill('edited@example.invalid');
  await page.locator('[data-tour="save-quote-btn"]').click();
  await expect(email(page)).toHaveValue('edited@example.invalid');
  await expect.poll(() => f.reads.filter(r => r.entity === 'Quote' && r.suffix === A).length).toBe(3);
  await expect(email(page)).toHaveValue('edited@example.invalid');
  expect(f.errors).toEqual([]);
});
test('a failed autosave is not automatically executed a second time', async ({ page }) => {
  const f = await setup(page); await f.open(A);
  await expect(email(page)).toHaveValue('alice@example.invalid');
  await expect.poll(() => page.evaluate(() => window.__tricoastRequests().inFlight)).toBe(0);
  f.controls.failQuoteWrites = 1;
  await email(page).fill('unsaved@example.invalid');
  await expect.poll(() => f.writes.filter(w => w.entity === 'Quote' && w.suffix === A).length, { timeout: 10000 }).toBe(1);
  // The removed retry fired after 8 seconds. Verify past that boundary.
  await page.waitForTimeout(8500);
  expect(f.writes.filter(w => w.entity === 'Quote' && w.suffix === A)).toHaveLength(1);
  await expect(email(page)).toHaveValue('unsaved@example.invalid');
});