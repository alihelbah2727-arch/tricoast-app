# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: traffic-resilience.e2e.js >> quick quote switch never shows the previous customer while loading
- Location: tests/e2e/traffic-resilience.e2e.js:87:1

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
    - waiting for "http://127.0.0.1:5173/quote/aaaaaaaaaaaaaaaaaaaaaaaa?app_id=69ebcaa8425be0da00726f40&app_base_url=http%3A%2F%2F127.0.0.1%3A5173&t=1792771332416" navigation to finish...
    - navigated to "http://127.0.0.1:5173/quote/aaaaaaaaaaaaaaaaaaaaaaaa?app_id=69ebcaa8425be0da00726f40&app_base_url=http%3A%2F%2F127.0.0.1%3A5173&t=1792771332416"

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
  21  |   page.on('pageerror', e => errors.push(e.message));
  22  |   await page.addInitScript(() => { sessionStorage.setItem('vite_cache_version', '16'); });
  23  |   await page.route('**/*', async route => {
  24  |     const req = route.request(), url = new URL(req.url());
  25  |     if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
  26  |     if (!url.pathname.startsWith('/api/')) return route.continue();
  27  |     const json = (body, status = 200, headers = {}) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body), headers });
  28  |     if (url.pathname.includes('public-settings')) return json({ id: APP, public_settings: {} });
  29  |     if (url.pathname.endsWith('/User/me')) return json(user);
  30  |     const match = url.pathname.match(/entities\/([^/]+)(?:\/(.*))?/);
  31  |     if (match) {
  32  |       const [, entity, suffix = ''] = match;
  33  |       const q = JSON.parse(url.searchParams.get('q') || '{}');
  34  |       if (req.method() !== 'GET' && suffix !== 'aggregate') {
  35  |         writes.push({ entity, suffix, body: req.postDataJSON() });
  36  |         if (entity === 'Quote' && db[suffix]) Object.assign(db[suffix], req.postDataJSON());
  37  |         return json(db[suffix] || { id: suffix || 'fixture-created', ...req.postDataJSON() });
  38  |       }
  39  |       reads.push({ entity, suffix, q, at: Date.now() });
  40  |       if (entity === 'Quote' && db[suffix]) {
  41  |         if (controls.failQuoteReads-- > 0) return json({ error: 'app entity traffic volume limit exceeded; retry after 1 seconds' }, 429, { 'retry-after': '1' });
  42  |         if (suffix === B && controls.delayB) await new Promise(r => setTimeout(r, controls.delayB));
  43  |         return json(db[suffix]);
  44  |       }
  45  |       if (entity === 'Lead' && suffix) return json({ id: suffix, source: 'Home Depot', booking_id: 'FIX-LEAD' });
  46  |       if (suffix === 'count') return json({ count: entity === 'Quote' ? 2 : 0 });
  47  |       if (suffix === 'aggregate') return json({ rows: [], truncated: false });
  48  |       let rows = [];
  49  |       if (entity === 'Quote') rows = q.parent_quote_id ? [] : Object.values(db);
  50  |       if (entity === 'ServiceLineItem') rows = [{ id: 'service-' + q.quote_id, quote_id: q.quote_id, service_type: 'Custom', line_item_name: 'Fixture service', description: 'Fixture work', quantity: 1, unit_price: 1000, total_price: 1000, is_optional: false, approval_status: 'Approved' }];
  51  |       if (entity === 'QuoteReport') rows = [{ id: 'report-' + q.quote_id, quote_id: q.quote_id, site_visit_date: '2026-10-23' }];
  52  |       if (entity === 'Customer') rows = [{ id: 'dddddddddddddddddddddddd', name: 'Alice', email: 'alice@example.invalid' }];
  53  |       if (entity === 'StoreCatalog') rows = [{ id: 'store', store_number: '7001', store_name: 'Fixture Store' }];
  54  |       return json(suffix === 'v2/list' ? { items: rows, has_more: false, next_cursor: null } : rows);
  55  |     }
  56  |     if (url.pathname.includes('/functions/')) {
  57  |       const fn = url.pathname.split('/functions/')[1];
  58  |       if (req.method() === 'POST') writes.push({ fn, body: req.postDataJSON() });
  59  |       if (fn === 'listAllUsers') return json({ users: [user] });
  60  |       if (fn === 'saveQuoteLineItems') {
  61  |         const body = req.postDataJSON();
  62  |         return json({ success: true, services: body.services || [], materials: body.materials || [] });
  63  |       }
  64  |       return json({});
  65  |     }
  66  |     return json({});
  67  |   });
  68  |   const open = id => page.goto('/quote/' + id + '?app_id=' + APP + '&access_token=fixture&app_base_url=http://127.0.0.1:5173');
  69  |   const navigate = id => page.evaluate(id => {
  70  |     history.pushState({}, '', '/quote/' + id); dispatchEvent(new PopStateEvent('popstate'));
  71  |   }, id);
  72  |   return { reads, writes, errors, controls, db, open, navigate };
  73  | }
  74  | const email = page => page.locator('[data-tour="customer-section"] input[type="email"]');
  75  | test('opens, closes and reopens without customer-list or hidden history reads', async ({ page }) => {
  76  |   const f = await setup(page); await f.open(A);
  77  |   await expect(email(page)).toHaveValue('alice@example.invalid');
  78  |   await expect(page.getByText('Fixture service', { exact: false }).first()).toBeVisible();
  79  |   expect(f.reads.filter(r => r.entity === 'Customer')).toHaveLength(0);
  80  |   expect(f.reads.filter(r => ['QuoteVersion', 'QuoteActivityLog'].includes(r.entity))).toHaveLength(0);
  81  |   await f.navigate(B); await expect(email(page)).toHaveValue('bob@example.invalid');
  82  |   await f.navigate(A); await expect(email(page)).toHaveValue('alice@example.invalid');
  83  |   expect(f.reads.filter(r => r.entity === 'Quote' && r.suffix === A)).toHaveLength(1);
  84  |   expect(f.errors).toEqual([]);
  85  |   console.log('QUOTE_OPEN_READS', JSON.stringify(f.reads.map(({ entity, suffix }) => ({ entity, suffix }))));
  86  | });
  87  | test('quick quote switch never shows the previous customer while loading', async ({ page }) => {
> 88  |   const f = await setup(page); await f.open(A); await expect(email(page)).toHaveValue('alice@example.invalid');
      |                                                                           ^ Error: expect(locator).toHaveValue(expected) failed
  89  |   f.controls.delayB = 1200; await f.navigate(B);
  90  |   await expect(email(page)).not.toBeVisible();
  91  |   await f.navigate(A); await expect(email(page)).toHaveValue('alice@example.invalid');
  92  |   await page.waitForTimeout(1400);
  93  |   await expect(email(page)).toHaveValue('alice@example.invalid');
  94  |   expect(f.errors).toEqual([]);
  95  | });
  96  | test('initial SDK 429 recovers automatically with no manual click', async ({ page }) => {
  97  |   const f = await setup(page); f.controls.failQuoteReads = 1; await f.open(A);
  98  |   await expect(email(page)).toHaveValue('alice@example.invalid', { timeout: 15000 });
  99  |   const attempts = f.reads.filter(r => r.entity === 'Quote' && r.suffix === A);
  100 |   expect(attempts).toHaveLength(2);
  101 |   expect(attempts[1].at - attempts[0].at).toBeGreaterThanOrEqual(1000);
  102 |   expect(f.errors).toEqual([]);
  103 | });
  104 | test('edits save once after detail reads complete', async ({ page }) => {
  105 |   const f = await setup(page); await f.open(A);
  106 |   await expect(email(page)).toHaveValue('alice@example.invalid');
  107 |   await expect(page.getByText('Fixture service', { exact: false }).first()).toBeVisible();
  108 |   await email(page).fill('edited@example.invalid');
  109 |   await page.locator('[data-tour="save-quote-btn"]').click();
  110 |   await expect.poll(() => f.writes.filter(w => w.entity === 'Quote' && w.suffix === A && w.body.customer_email === 'edited@example.invalid').length).toBe(1);
  111 |   expect(f.errors).toEqual([]);
  112 | });
  113 | 
```