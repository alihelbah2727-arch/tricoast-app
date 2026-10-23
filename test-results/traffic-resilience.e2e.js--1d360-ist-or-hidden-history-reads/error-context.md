# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: traffic-resilience.e2e.js >> opens, closes and reopens without customer-list or hidden history reads
- Location: tests/e2e/traffic-resilience.e2e.js:76:1

# Error details

```
Error: expect(locator).toHaveValue(expected) failed

Locator: locator('[data-tour="customer-section"] input[type="email"]')
Expected: "alice@example.invalid"
Timeout: 15000ms
Error: element(s) not found

Call log:
  - Expect "toHaveValue" locator('[data-tour="customer-section"] input[type="email"]') with timeout 15000ms
  - waiting for locator('[data-tour="customer-section"] input[type="email"]')

```

```yaml
- region "Notifications alt+T"
```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test';
  2   | 
  3   | // Entire API is mocked. These checks consume ZERO production entity reads.
  4   | const APP = '69ebcaa8425be0da00726f40';
  5   | const A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  6   | const B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
  7   | const user = { id: 'cccccccccccccccccccccccc', email: 'fixture@example.invalid', full_name: 'Fixture Admin', role: 'admin', passcode_verified: true, region: 'Ontario', first_sign_in_date: '2026-01-01' };
  8   | const quote = (id, name) => ({
  9   |   id, customer_name: name, customer_email: name.toLowerCase() + '@example.invalid',
  10  |   customer_phone: '4165550100', customer_id: 'dddddddddddddddddddddddd',
  11  |   quote_number: id === A ? 'TC-FIX-A' : 'TC-FIX-B', renovation_type: '3PC Bathroom',
  12  |   status: 'New', is_active: true, region: 'Ontario', sales_rep_name: user.full_name,
  13  |   sales_rep_email: user.email, store_number: '7001', lead_id: 'eeeeeeeeeeeeeeeeeeeeeeee',
  14  |   quote_date: '2026-10-23', created_date: '2026-10-23T01:00:00Z',
  15  |   updated_date: '2026-10-23T01:00:00Z', tax_rate: 13, subtotal: 1000, total: 1130,
  16  | });
  17  | async function setup(page) {
  18  |   const db = { [A]: quote(A, 'Alice'), [B]: quote(B, 'Bob') };
  19  |   const reads = [], writes = [], errors = [];
  20  |   const controls = { failQuoteReads: 0, delayB: 0 };
  21  |   page.on('pageerror', e => { errors.push(e.message); console.log('BROWSER_ERROR', e.message); });
  22  |   page.on('console', message => { if (message.type() === 'error') console.log('BROWSER_CONSOLE', message.text().slice(0, 500)); });
  23  |   await page.addInitScript(() => { sessionStorage.setItem('vite_cache_version', '16'); });
  24  |   await page.route('**/*', async route => {
  25  |     const req = route.request(), url = new URL(req.url());
  26  |     if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
  27  |     if (!url.pathname.startsWith('/api/')) return route.continue();
  28  |     const json = (body, status = 200, headers = {}) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers });
  29  |     if (url.pathname.includes('public-settings')) return json({ id: APP, public_settings: {} });
  30  |     if (url.pathname.endsWith('/User/me')) return json(user);
  31  |     const match = url.pathname.match(/entities\/([^/]+)(?:\/(.*))?/);
  32  |     if (match) {
  33  |       const [, entity, suffix = ''] = match;
  34  |       const q = JSON.parse(url.searchParams.get('q') || '{}');
  35  |       if (req.method() !== 'GET' && suffix !== 'aggregate') {
  36  |         writes.push({ entity, suffix, body: req.postDataJSON() });
  37  |         if (entity === 'Quote' && db[suffix]) Object.assign(db[suffix], req.postDataJSON());
  38  |         return json(db[suffix] || { id: suffix || 'fixture-created', ...req.postDataJSON() });
  39  |       }
  40  |       reads.push({ entity, suffix, q, at: Date.now() });
  41  |       if (entity === 'Quote' && db[suffix]) {
  42  |         if (controls.failQuoteReads-- > 0) return json({ error: 'app entity traffic volume limit exceeded; retry after 1 seconds' }, 429, { 'retry-after': '1' });
  43  |         if (suffix === B && controls.delayB) await new Promise(r => setTimeout(r, controls.delayB));
  44  |         return json(db[suffix]);
  45  |       }
  46  |       if (entity === 'Lead' && suffix) return json({ id: suffix, source: 'Home Depot', booking_id: 'FIX-LEAD' });
  47  |       if (suffix === 'count') return json({ count: entity === 'Quote' ? 2 : 0 });
  48  |       if (suffix === 'aggregate') return json({ rows: [], truncated: false });
  49  |       let rows = [];
  50  |       if (entity === 'Quote') rows = q.parent_quote_id ? [] : Object.values(db);
  51  |       if (entity === 'ServiceLineItem') rows = [{ id: 'service-' + q.quote_id, quote_id: q.quote_id, service_type: 'Custom', line_item_name: 'Fixture service', description: 'Fixture work', quantity: 1, unit_price: 1000, total_price: 1000, is_optional: false, approval_status: 'Approved' }];
  52  |       if (entity === 'QuoteReport') rows = [{ id: 'report-' + q.quote_id, quote_id: q.quote_id, site_visit_date: '2026-10-23' }];
  53  |       if (entity === 'Customer') rows = [{ id: 'dddddddddddddddddddddddd', name: 'Alice', email: 'alice@example.invalid' }];
  54  |       if (entity === 'StoreCatalog') rows = [{ id: 'store', store_number: '7001', store_name: 'Fixture Store' }];
  55  |       return json(suffix === 'v2/list' ? { items: rows, has_more: false, next_cursor: null } : rows);
  56  |     }
  57  |     if (url.pathname.includes('/functions/')) {
  58  |       const fn = url.pathname.split('/functions/')[1];
  59  |       if (req.method() === 'POST') writes.push({ fn, body: req.postDataJSON() });
  60  |       if (fn === 'listAllUsers') return json({ users: [user] });
  61  |       if (fn === 'saveQuoteLineItems') {
  62  |         const body = req.postDataJSON();
  63  |         return json({ success: true, services: body.services || [], materials: body.materials || [] });
  64  |       }
  65  |       return json({});
  66  |     }
  67  |     return json({});
  68  |   });
  69  |   const open = id => page.goto('/quote/' + id + '?app_id=' + APP + '&access_token=fixture&app_base_url=http://127.0.0.1:5173');
  70  |   const navigate = id => page.evaluate(id => {
  71  |     history.pushState({}, '', '/quote/' + id); dispatchEvent(new PopStateEvent('popstate'));
  72  |   }, id);
  73  |   return { reads, writes, errors, controls, db, open, navigate };
  74  | }
  75  | const email = page => page.locator('[data-tour="customer-section"] input[type="email"]');
  76  | test('opens, closes and reopens without customer-list or hidden history reads', async ({ page }) => {
  77  |   const f = await setup(page); await f.open(A);
> 78  |   await expect(email(page)).toHaveValue('alice@example.invalid');
      |                             ^ Error: expect(locator).toHaveValue(expected) failed
  79  |   await expect(page.getByText('Fixture service', { exact: false }).first()).toBeVisible();
  80  |   expect(f.reads.filter(r => r.entity === 'Customer')).toHaveLength(0);
  81  |   expect(f.reads.filter(r => ['QuoteVersion', 'QuoteActivityLog'].includes(r.entity))).toHaveLength(0);
  82  |   await f.navigate(B); await expect(email(page)).toHaveValue('bob@example.invalid');
  83  |   await f.navigate(A); await expect(email(page)).toHaveValue('alice@example.invalid');
  84  |   expect(f.reads.filter(r => r.entity === 'Quote' && r.suffix === A)).toHaveLength(1);
  85  |   expect(f.errors).toEqual([]);
  86  |   console.log('QUOTE_OPEN_READS', JSON.stringify(f.reads.map(({ entity, suffix }) => ({ entity, suffix }))));
  87  | });
  88  | test('quick quote switch never shows the previous customer while loading', async ({ page }) => {
  89  |   const f = await setup(page); await f.open(A); await expect(email(page)).toHaveValue('alice@example.invalid');
  90  |   f.controls.delayB = 1200; await f.navigate(B);
  91  |   await expect(email(page)).not.toBeVisible();
  92  |   await f.navigate(A); await expect(email(page)).toHaveValue('alice@example.invalid');
  93  |   await page.waitForTimeout(1400);
  94  |   await expect(email(page)).toHaveValue('alice@example.invalid');
  95  |   expect(f.errors).toEqual([]);
  96  | });
  97  | test('initial SDK 429 recovers automatically with no manual click', async ({ page }) => {
  98  |   const f = await setup(page); f.controls.failQuoteReads = 1; await f.open(A);
  99  |   await expect(email(page)).toHaveValue('alice@example.invalid', { timeout: 15000 });
  100 |   const attempts = f.reads.filter(r => r.entity === 'Quote' && r.suffix === A);
  101 |   expect(attempts).toHaveLength(2);
  102 |   expect(attempts[1].at - attempts[0].at).toBeGreaterThanOrEqual(1000);
  103 |   expect(f.errors).toEqual([]);
  104 | });
  105 | test('edits save once after detail reads complete', async ({ page }) => {
  106 |   const f = await setup(page); await f.open(A);
  107 |   await expect(email(page)).toHaveValue('alice@example.invalid');
  108 |   await expect(page.getByText('Fixture service', { exact: false }).first()).toBeVisible();
  109 |   await email(page).fill('edited@example.invalid');
  110 |   await page.locator('[data-tour="save-quote-btn"]').click();
  111 |   await expect.poll(() => f.writes.filter(w => w.entity === 'Quote' && w.suffix === A && w.body.customer_email === 'edited@example.invalid').length).toBe(1);
  112 |   expect(f.errors).toEqual([]);
  113 | });
  114 | 
```