// Security + documents: quote PDF rendering, the tracked PDF redirect, SharePoint browsing.
//
// Functions covered: getQuotePdfUrl, trackAndRedirectPdf, getSharePointFiles.
// Findings: S11 (open redirect, paid renders), S18 (no role checks), S20 (no HTML
//   escaping), M1 (financing figure); NEW-SEC-2.
//
// Plain English: who can render a quote PDF, what the PDF says (scope order,
// allowances, tax label, financing line), where the PDF link redirects, and who
// can browse SharePoint. DocRaptor and Microsoft Graph are stubbed. Synthetic data only.
import { describe, expect, it } from 'vitest';
import { setup, staff, useHarness } from './_helpers.js';

useHarness();

const quote = (o = {}) => ({
  id: 'q-pdf', quote_number: 'TC-7001', customer_name: 'Test Customer', customer_address: '1 Test St',
  customer_email: 'cust@example.test', customer_phone: '555-0100', sales_rep_name: 'Test Rep', sales_rep_email: 'rep@example.test',
  store_name: 'Test Store', store_number: '7001', region: 'Ontario', renovation_type: '3PC Bathroom',
  quote_date: '2026-03-15T12:00:00.000Z', subtotal: 10000, total: 11300, ...o,
});
const services = [
  { quote_id: 'q-pdf', line_item_name: 'Paint', category: 'Painting', description: 'Paint walls' },
  { quote_id: 'q-pdf', line_item_name: 'Demo', service_type: 'Demolition', description: '- Remove tub\n- Remove tile' },
  { quote_id: 'q-pdf', line_item_name: 'Plumb', category: 'Plumbing', plumbing_description: 'Rough-in plumbing' },
  { quote_id: 'q-pdf', line_item_name: 'Heated floor', category: 'Flooring', is_optional: true, unit_price: 850 },
  { quote_id: 'q-pdf', line_item_name: 'Niche', is_custom: true, description: 'Custom niche' },
];
const materials = [
  { quote_id: 'q-pdf', material: 'Vanity', unit_price: 200, quantity: 2 },
  { quote_id: 'q-pdf', material: 'Tile', material_allowance: 5, quantity: 40, description: 'Porcelain' },
  { quote_id: 'q-pdf', material: 'Grout' },
];
const docEnv = (o = {}) => ({
  user: staff.rep(), secrets: { DOCRAPTOR_API_KEY: 'dr_test' },
  data: { Quote: [quote(o.quote)], ServiceLineItem: services, MaterialLineItem: materials, ...(o.data || {}) },
  ...(o.extra || {}),
});
const renderedHtml = (env) => env.fetchCalls('https://docraptor.com/docs')[0].json.doc.document_content;

describe('getQuotePdfUrl', () => {
  it('anonymous callers get 401 and no DocRaptor job is started', async () => {
    const { env, fn } = await setup('getQuotePdfUrl', docEnv());
    const res = await fn.call({ quote_id: 'q-pdf' }, { anonymous: true });
    expect(res.status).toBe(401);
    expect(env.fetchCalls()).toEqual([]);
  });

  it('400 without quote_id; 404 for an unknown quote (no render)', async () => {
    const { env, fn } = await setup('getQuotePdfUrl', docEnv());
    expect((await fn.call({})).status).toBe(400);
    expect((await fn.call({ quote_id: 'nope' })).status).toBe(404);
    expect(env.fetchCalls()).toEqual([]);
  });

  it('renders scope in construction order, bullets, allowances and optional items; uploads with a safe file name', async () => {
    const { env, fn } = await setup('getQuotePdfUrl', docEnv());
    const res = await fn.call({ quote_id: 'q-pdf' });
    expect(res.status).toBe(200);
    const [call] = env.fetchCalls('https://docraptor.com/docs');
    expect(call.json.user_credentials).toBe('dr_test');
    expect(call.json.doc.type).toBe('pdf');
    const html = call.json.doc.document_content;
    const pos = (s) => html.indexOf(s);
    expect(pos('>Demolition<')).toBeGreaterThan(-1);
    expect(pos('>Demolition<')).toBeLessThan(pos('>Plumbing<'));
    expect(pos('>Plumbing<')).toBeLessThan(pos('>Painting<'));
    expect(html).toContain('<span>Remove tub</span>');
    expect(html).toContain('Rough-in plumbing');
    expect(html).toContain('Custom niche'); // custom line without a category is still in scope
    expect(html).toContain('<li>Vanity (unit price 400.00)</li>');
    expect(html).toContain('<li>Tile – Porcelain (allowance 200.00)</li>');
    expect(html).toContain('<li>Grout</li>');
    // Optional items go in their own box, not the scope list.
    expect(html).toContain('Optional Line Items');
    expect(html).toContain('850.00');
    expect(html.slice(0, pos('Optional Line Items'))).not.toContain('Heated floor');
    expect(html).toContain('10000.00 <span style="font-weight:400;color:#888;">(+HST)</span>');
    expect(html).toContain('Store: Test Store (7001)');
    const [up] = env.integrationCalls('UploadFile');
    expect(up.args.file.name).toBe('quote-Test_Customer-3PC_Bathroom-TC-7001.pdf');
    expect(up.args.file.type).toBe('application/pdf');
    expect(res.json.file_url).toBe(up.result.file_url);
  });

  it('BC quotes are labelled GST; condo surcharge and notes appear when set', async () => {
    const { env, fn } = await setup('getQuotePdfUrl', docEnv({ quote: { region: 'British Columbia', condo_charge: 1000, notes: 'Line A\nLine B', optional_line_items: 'Towel bar' } }));
    await fn.call({ quote_id: 'q-pdf' });
    const html = renderedHtml(env);
    expect(html).toContain('(+GST)');
    expect(html).toContain('Condo Surcharge (10%):</td><td style="text-align:right;font-weight:600;">1000.00');
    expect(html).toContain('Line A<br>Line B');
    expect(html).toContain('Towel bar');
  });

  it('a merged quote lists each source quote and groups scope by renovation type', async () => {
    const data = {
      Quote: [quote({ merged_from_quote_ids: ['q-a', 'q-b'] }), { id: 'q-a', quote_number: 'TC-A', renovation_type: 'Kitchen', total: 5000 }, { id: 'q-b', quote_number: 'TC-B', total: 6300 }],
      ServiceLineItem: [
        { quote_id: 'q-pdf', line_item_name: 'K', category: 'Backsplash', source_renovation_type: 'Kitchen', description: 'Kitchen splash' },
        { quote_id: 'q-pdf', line_item_name: 'B', category: 'Plumbing', description: 'Bath plumbing' },
      ],
      MaterialLineItem: [],
    };
    const { env, fn } = await setup('getQuotePdfUrl', { user: staff.rep(), data });
    await fn.call({ quote_id: 'q-pdf' });
    const html = renderedHtml(env);
    expect(html).toContain('Merged From');
    expect(html).toContain('TC-A');
    expect(html).toContain('5000.00');
    expect(html).toContain('6300.00');
    expect(html).toMatch(/border-left:3px solid #F26522;">Kitchen<\/div>/);
    expect(html).toMatch(/border-left:3px solid #F26522;">3PC Bathroom<\/div>/);
  });

  it('a DocRaptor failure returns 500 with the provider error and uploads nothing', async () => {
    const { env, fn } = await setup('getQuotePdfUrl', docEnv());
    env.onFetch('https://docraptor.com/docs', () => ({ status: 422, body: 'bad html' }));
    const res = await fn.call({ quote_id: 'q-pdf' });
    expect(res.status).toBe(500);
    expect(res.json).toEqual({ error: 'PDF generation failed', details: 'bad html' });
    expect(env.integrationCalls('UploadFile')).toEqual([]);
  });

  // Review S11: every call is a new, billable (test: false) render; nothing is cached.
  it('S11: two calls for the same quote start two paid DocRaptor renders', async () => {
    const { env, fn } = await setup('getQuotePdfUrl', docEnv());
    await fn.call({ quote_id: 'q-pdf' });
    await fn.call({ quote_id: 'q-pdf' });
    const calls = env.fetchCalls('https://docraptor.com/docs');
    expect(calls).toHaveLength(2);
    expect(calls.every((c) => c.json.doc.test === false)).toBe(true);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S18: a subcontractor cannot render any quote\'s customer PDF', async () => {
    const { env, fn } = await setup('getQuotePdfUrl', docEnv({ extra: { user: staff.subcontractor() } }));
    const res = await fn.call({ quote_id: 'q-pdf' });
    expect(res.status).toBe(403);
    expect(env.fetchCalls('https://docraptor.com')).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG M1: the financing line for $10,000 at 8.99% over 60 months shows about $207.54/month', async () => {
    const { env, fn } = await setup('getQuotePdfUrl', docEnv({ quote: { total: 10000 } }));
    await fn.call({ quote_id: 'q-pdf' });
    // Current output is $89.90 (total * 0.00899).
    expect(renderedHtml(env)).toContain('$207.54 per month for 60 months at 8.99% APR');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S20: customer-controlled text is HTML-escaped in the PDF source', async () => {
    const { env, fn } = await setup('getQuotePdfUrl', docEnv({ quote: { customer_name: '<script>alert(1)</script>' } }));
    await fn.call({ quote_id: 'q-pdf' });
    expect(renderedHtml(env)).not.toContain('<script>alert(1)</script>');
  });
});

describe('trackAndRedirectPdf', () => {
  const get = (fn, qs) => fn.call(undefined, { method: 'GET', anonymous: true, url: `https://fake-base44.test/functions/trackAndRedirectPdf?${qs}` });

  it('400 when neither quote_id nor pdf_url is given', async () => {
    const { fn } = await setup('trackAndRedirectPdf', docEnv());
    const res = await get(fn, '');
    expect(res.status).toBe(400);
  });

  it('with a quote_id and pdf_url: records the view and redirects to the stored PDF without rendering', async () => {
    const { env, fn } = await setup('trackAndRedirectPdf', docEnv());
    const res = await get(fn, 'quote_id=q-pdf&customer_email=cust%40example.test&quote_number=TC-7001&pdf_url=' + encodeURIComponent('https://fake-files.test/q.pdf'));
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://fake-files.test/q.pdf');
    expect(env.fetchCalls('https://docraptor.com')).toEqual([]);
    expect(env.records('QuoteView')).toEqual([expect.objectContaining({
      quote_id: 'q-pdf', quote_number: 'TC-7001', viewer_email: 'cust@example.test', duration_seconds: 0,
    })]);
    expect(env.records('QuoteView')[0].session_id).toMatch(/^pdf-/);
  });

  it('with only a quote_id: renders a fresh PDF, uploads it, logs an "unknown" viewer, redirects to the upload', async () => {
    const { env, fn } = await setup('trackAndRedirectPdf', docEnv());
    const res = await get(fn, 'quote_id=q-pdf');
    expect(res.status).toBe(302);
    const [up] = env.integrationCalls('UploadFile');
    expect(up.args.file.name).toBe('quote-TC-7001.pdf');
    expect(res.headers.get('location')).toBe(up.result.file_url);
    const html = renderedHtml(env);
    expect(html.indexOf('>Demolition<')).toBeLessThan(html.indexOf('>Painting<'));
    expect(html).toContain('<li>Vanity (unit price 400.00)</li>');
    expect(env.records('QuoteView')[0]).toMatchObject({ viewer_email: 'unknown', viewer_name: 'Customer' });
  });

  it('an unknown quote with no pdf_url fails with 500 and records no view', async () => {
    const { env, fn } = await setup('trackAndRedirectPdf', docEnv());
    const res = await get(fn, 'quote_id=missing');
    expect(res.status).toBe(500);
    expect(res.text).toMatch(/Quote not found/);
    expect(env.records('QuoteView')).toEqual([]);
  });

  it('a DocRaptor failure is reported as 500', async () => {
    const { env, fn } = await setup('trackAndRedirectPdf', docEnv());
    env.onFetch('https://docraptor.com/docs', () => ({ status: 500, body: 'down' }));
    const res = await get(fn, 'quote_id=q-pdf');
    expect(res.status).toBe(500);
    expect(res.text).toContain('PDF generation failed: down');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S11: a pdf_url pointing outside the app\'s file storage is not redirected to (open redirect)', async () => {
    const { fn } = await setup('trackAndRedirectPdf', docEnv());
    const res = await get(fn, 'pdf_url=' + encodeURIComponent('https://phish.example/update-card'));
    expect(res.headers?.get('location') ?? null).not.toBe('https://phish.example/update-card');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-SEC-2: the link-tracked PDF includes custom line items that have no category (same scope as getQuotePdfUrl)', async () => {
    const { env, fn } = await setup('trackAndRedirectPdf', docEnv());
    await get(fn, 'quote_id=q-pdf');
    expect(renderedHtml(env)).toContain('Custom niche');
  });
});

describe('getSharePointFiles', () => {
  const graph = (o = {}) => [
    { match: 'https://graph.microsoft.com/v1.0/sites/root', respond: () => ({ json: o.root ?? { id: 'site-1', displayName: 'Tri Coast Test', siteCollection: { hostname: 'tenant.example' } } }) },
    { match: /\/sites\/site-1\/drives$/, respond: () => ({ json: o.drives ?? { value: [{ id: 'drive-1', name: 'Documents' }] } }) },
    { match: /\/drives\/drive-1\/root/, respond: () => ({ json: { value: [
      { id: 'f1', name: 'Contract.pdf', size: 1200, lastModifiedDateTime: '2026-01-02T00:00:00Z', webUrl: 'https://tenant.example/f1', '@microsoft.graph.downloadUrl': 'https://tenant.example/dl/f1?tempauth=x', file: { mimeType: 'application/pdf' } },
      { id: 'd1', name: 'Photos', folder: { childCount: 3 } },
    ] } }) },
  ];

  it('refuses anonymous callers without calling Graph', async () => {
    const { env, fn } = await setup('getSharePointFiles', { fetch: graph() });
    const res = await fn.call({ folderPath: 'Customers' }, { anonymous: true });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(env.fetchCalls()).toEqual([]);
  });

  it('lists the requested folder with the connector token and maps files and folders', async () => {
    const { env, fn } = await setup('getSharePointFiles', { user: staff.pm(), fetch: graph(), connectors: { share_point: { accessToken: 'sp-token' } } });
    const res = await fn.call({ folderPath: 'Customers/TC-7001' });
    expect(res.json).toEqual({
      driveName: 'Documents', siteName: 'Tri Coast Test',
      files: [
        { id: 'f1', name: 'Contract.pdf', size: 1200, lastModified: '2026-01-02T00:00:00Z', webUrl: 'https://tenant.example/f1', downloadUrl: 'https://tenant.example/dl/f1?tempauth=x', isFolder: false, mimeType: 'application/pdf' },
        { id: 'd1', name: 'Photos', isFolder: true, mimeType: null },
      ],
    });
    const urls = env.fetchCalls().map((c) => c.url);
    expect(urls[2]).toBe('https://graph.microsoft.com/v1.0/drives/drive-1/root:/Customers/TC-7001:/children');
    expect(env.fetchCalls().every((c) => c.headers.authorization === 'Bearer sp-token')).toBe(true);
  });

  it('without a folder path it lists the drive root', async () => {
    const { env, fn } = await setup('getSharePointFiles', { user: staff.pm(), fetch: graph() });
    await fn.call({});
    expect(env.fetchCalls().at(-1).url).toBe('https://graph.microsoft.com/v1.0/drives/drive-1/root/children');
  });

  it('500 when the tenant cannot be resolved; 404 when the site has no drives', async () => {
    const a = await setup('getSharePointFiles', { user: staff.pm(), fetch: graph({ root: { error: 'x' } }) });
    expect((await a.fn.call({})).status).toBe(500);
    const b = await setup('getSharePointFiles', { user: staff.pm(), fetch: graph({ drives: { value: [] } }) });
    expect((await b.fn.call({})).status).toBe(404);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S18: a subcontractor cannot browse arbitrary SharePoint folders or get pre-authenticated download links', async () => {
    const { env, fn } = await setup('getSharePointFiles', { user: staff.subcontractor(), fetch: graph() });
    const res = await fn.call({ folderPath: 'HR/Payroll' });
    expect(res.status).toBe(403);
    expect(env.fetchCalls()).toEqual([]);
  });
});
