// Security: unauthenticated AI/file endpoints and store-pool leave coverage.
//
// Functions covered: analyzeCompetingQuote, traceDrawing, assignLeaveCoverage.
// Findings: S8 (store rep pools writable by anyone), S12 (anonymous file hosting and AI cost).
//
// Plain English: the competing-quote analyser and drawing tracer run paid AI calls
// and (for the analyser) store uploads publicly; leave coverage adds covering reps
// to store lead-routing pools. Tests check the business results (verdicts, logs,
// pool contents, idempotency) and that the missing caller checks are recorded as
// known bugs. InvokeLLM is stubbed. Synthetic data only.
import { describe, expect, it } from 'vitest';
import { setup, staff, useHarness } from './_helpers.js';

useHarness();

const pass1 = { competitor_name: 'Example Renos', total_cost: 20000, total_cost_includes_tax: false, permits_included: false, warranty_stated: '1 year' };
const pass2 = (o = {}) => ({
  summary: 'They exclude permits.', normalized_competitor_total: 22600, competitor_total_note: 'Added 13% HST',
  comparison: [{ label: 'Permit Handling', competitor: 'Excluded', us: 'Included', verdict: 'better' }],
  hidden_costs: [{ item: 'Permits', estimated_range: '$800 – $1,500', explanation: 'Not included' }],
  our_advantages: ['Permits handled'], gap_analysis: [{ title: 'Permits Not Included', risk: 'x', severity: 'high' }], ...o,
});
const llm = (p1 = pass1, p2 = pass2()) => ({ InvokeLLM: (args) => (args.file_urls ? p1 : p2) });

describe('analyzeCompetingQuote', () => {
  it('400 when neither a file URL nor base64 data is given, or the base64 is malformed (no AI call)', async () => {
    const { env, fn } = await setup('analyzeCompetingQuote', { integrations: llm() });
    expect((await fn.call({}, { anonymous: true })).status).toBe(400);
    expect((await fn.call({ file_base64: 'not-a-data-url' }, { anonymous: true })).status).toBe(400);
    expect(env.integrationCalls('InvokeLLM')).toEqual([]);
    expect(env.integrationCalls('UploadFile')).toEqual([]);
  });

  it('two-pass analysis: extracts figures, compares, and logs a "we are cheaper" verdict when we are $500+ below', async () => {
    const { env, fn } = await setup('analyzeCompetingQuote', { integrations: llm() });
    const res = await fn.call({
      file_url: 'https://fake-files.test/comp.pdf', renovation_type: '3PC Bathroom', quote_id: 'q1', quote_number: 'TC-1', customer_name: 'Test Customer',
      our_quote: { total: 21000, subtotal: 18584.07, material_total: 3000 }, priority_categories: ['Warranty'],
    }, { anonymous: true });
    expect(res.status).toBe(200);
    expect(res.json.raw_numbers).toEqual(pass1);
    expect(res.json.normalized_competitor_total).toBe(22600);
    const [c1, c2] = env.integrationCalls('InvokeLLM');
    expect(c1.args.file_urls).toEqual(['https://fake-files.test/comp.pdf']);
    expect(c2.args.prompt).toContain('**3PC Bathroom** renovation');
    expect(c2.args.prompt).toContain('Total: $21000.00 (includes HST)');
    expect(c2.args.prompt).toContain('"competitor_name": "Example Renos"');
    // Priority category moves to the top of the comparison list.
    expect(c2.args.prompt.indexOf('- Warranty:')).toBeLessThan(c2.args.prompt.indexOf('- Total Cost:'));
    expect(env.records('QuoteComparisonLog')).toEqual([expect.objectContaining({
      quote_id: 'q1', quote_number: 'TC-1', competitor_name: 'Example Renos', our_total: 21000, competitor_stated_total: 20000,
      competitor_normalized_total: 22600, competitor_total_includes_tax: false, permits_included: false, overall_verdict: 'we_are_cheaper',
      gap_count: 1, hidden_cost_count: 1, gap_titles: ['Permits Not Included'],
    })]);
  });

  it.each([
    [22300, 22600, 'similar'],
    [23200, 22600, 'competitor_cheaper'],
    [null, 22600, 'unknown'],
  ])('verdict: our total %s vs competitor %s → %s', async (ours, comp, verdict) => {
    const { env, fn } = await setup('analyzeCompetingQuote', { integrations: llm(pass1, pass2({ normalized_competitor_total: comp })) });
    await fn.call({ file_url: 'https://fake-files.test/c.pdf', our_quote: ours ? { total: ours } : undefined }, { anonymous: true });
    expect(env.records('QuoteComparisonLog')[0]).toMatchObject({ overall_verdict: verdict, quote_id: 'unknown' });
  });

  it('falls back to the stated total when the AI gives no normalised total', async () => {
    const { env, fn } = await setup('analyzeCompetingQuote', { integrations: llm(pass1, pass2({ normalized_competitor_total: undefined })) });
    await fn.call({ file_url: 'https://fake-files.test/c.pdf', our_quote: { total: 20100 } }, { anonymous: true });
    expect(env.records('QuoteComparisonLog')[0]).toMatchObject({ overall_verdict: 'similar', competitor_normalized_total: null });
  });

  it('a document that is not a quote stops after pass 1 with no log row', async () => {
    const { env, fn } = await setup('analyzeCompetingQuote', { integrations: llm({ not_a_quote: true }) });
    const res = await fn.call({ file_url: 'https://fake-files.test/menu.pdf' }, { anonymous: true });
    expect(res.json).toMatchObject({ raw_numbers: null, comparison: [], gap_analysis: [] });
    expect(res.json.summary).toMatch(/does not appear to be a renovation quote/);
    expect(env.integrationCalls('InvokeLLM')).toHaveLength(1);
    expect(env.records('QuoteComparisonLog')).toEqual([]);
  });

  it('base64 uploads go to (public) file storage with the posted MIME type; admin standards override the defaults', async () => {
    const standards = { offering_description: 'CUSTOM OFFER', comparison_categories: [{ label: 'Cleanup', our_value: 'Daily' }], key_advantages: ['Fast'] };
    const { env, fn } = await setup('analyzeCompetingQuote', {
      integrations: llm(), data: { AppSettings: [{ key: 'tricoast_standards', value: JSON.stringify(standards) }] },
    });
    const data = `data:image/png;base64,${Buffer.from('PNGDATA').toString('base64')}`;
    await fn.call({ file_base64: data }, { anonymous: true });
    const [up] = env.integrationCalls('UploadFile');
    expect(up.args.file.name).toBe('upload.png');
    expect(up.args.file.type).toBe('image/png');
    expect(env.integrationCalls('InvokeLLM')[0].args.file_urls).toEqual([up.result.file_url]);
    const p2 = env.integrationCalls('InvokeLLM')[1].args.prompt;
    expect(p2).toContain('CUSTOM OFFER');
    expect(p2).toContain('- Cleanup: Daily');
    expect(p2).not.toContain('- Total Cost:');
  });

  it('an AI failure returns 500', async () => {
    const { fn } = await setup('analyzeCompetingQuote', { integrations: { InvokeLLM: () => { throw new Error('quota'); } } });
    const res = await fn.call({ file_url: 'https://fake-files.test/c.pdf' }, { anonymous: true });
    expect(res.status).toBe(500);
    expect(res.json.error).toBe('quota');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S12: an anonymous caller without a quote token cannot upload files or run the AI', async () => {
    const { env, fn } = await setup('analyzeCompetingQuote', { integrations: llm() });
    const html = `data:text/html;base64,${Buffer.from('<h1>hosted</h1>').toString('base64')}`;
    const res = await fn.call({ file_base64: html, file_name: 'page.html' }, { anonymous: true });
    expect([401, 403]).toContain(res.status);
    expect(env.integrationCalls('UploadFile')).toEqual([]);
    expect(env.integrationCalls('InvokeLLM')).toEqual([]);
  });
});

describe('traceDrawing', () => {
  it('400 without an image URL (no AI call)', async () => {
    const { env, fn } = await setup('traceDrawing', { user: staff.rep() });
    expect((await fn.call({})).status).toBe(400);
    expect(env.integrationCalls()).toEqual([]);
  });

  it('asks the vision model for wall segments on the requested canvas and returns them', async () => {
    const segments = [{ roomIndex: 0, start: { x: 0, y: 0 }, end: { x: 100, y: 0 } }];
    const { env, fn } = await setup('traceDrawing', { user: staff.rep(), integrations: { InvokeLLM: () => ({ segments }) } });
    const res = await fn.call({ image_url: 'https://fake-files.test/sketch.jpg', canvas_width: 1024, canvas_height: 768 });
    expect(res.json).toEqual({ segments });
    const [call] = env.integrationCalls('InvokeLLM');
    expect(call.args.file_urls).toEqual(['https://fake-files.test/sketch.jpg']);
    expect(call.args.prompt).toContain('1024 pixels wide and 768 pixels tall');
    expect(call.args.response_json_schema.required).toEqual(['segments']);
  });

  it('defaults to an 800x480 canvas and returns [] when the model gives no segments', async () => {
    const { env, fn } = await setup('traceDrawing', { user: staff.rep(), integrations: { InvokeLLM: () => ({}) } });
    const res = await fn.call({ image_url: 'https://fake-files.test/s.jpg' });
    expect(res.json).toEqual({ segments: [] });
    expect(env.integrationCalls('InvokeLLM')[0].args.prompt).toContain('800 pixels wide and 480 pixels tall');
  });

  it('an AI error returns 500', async () => {
    const { fn } = await setup('traceDrawing', { user: staff.rep(), integrations: { InvokeLLM: () => { throw new Error('model down'); } } });
    expect((await fn.call({ image_url: 'https://fake-files.test/s.jpg' })).status).toBe(500);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S12: an anonymous caller cannot run the paid vision model', async () => {
    const { env, fn } = await setup('traceDrawing', { integrations: { InvokeLLM: () => ({ segments: [] }) } });
    const res = await fn.call({ image_url: 'https://fake-files.test/s.jpg' }, { anonymous: true });
    expect([401, 403]).toContain(res.status);
    expect(env.integrationCalls('InvokeLLM')).toEqual([]);
  });
});

describe('assignLeaveCoverage', () => {
  const stores = () => [
    { id: 's1', store_number: '7001', representative_emails: ['leave@example.test'], rep_names: ['On Leave'] },
    { id: 's2', store_number: '7002', representative_emails: ['leave@example.test', 'Cover@Example.test'], rep_names: ['On Leave', 'Cover Rep'] },
  ];
  const users = [{ email: 'cover@example.test', full_name: 'Cover Rep', role: 'user' }];
  const body = (o = {}) => ({
    rep_email: 'leave@example.test', coverage_end_date: '2026-12-31',
    store_coverage: [{ store_number: '7001', covering_rep_email: 'cover@example.test' }], ...o,
  });

  it('400 without rep_email; no store is touched', async () => {
    const { env, fn } = await setup('assignLeaveCoverage', { user: staff.salesManager(), users, data: { StoreCatalog: stores() } });
    expect((await fn.call({ store_coverage: [] })).status).toBe(400);
    expect(env.writes('StoreCatalog')).toEqual([]);
  });

  it('adds the covering rep (name looked up from Users) to the store pool and tags the leave end date', async () => {
    const { env, fn } = await setup('assignLeaveCoverage', { user: staff.salesManager(), users, data: { StoreCatalog: stores() } });
    const res = await fn.call(body());
    expect(res.json).toMatchObject({ store_covered_count: 1, coverage_end_date: '2026-12-31' });
    const s1 = env.records('StoreCatalog').find((s) => s.id === 's1');
    expect(s1.representative_emails).toEqual(['leave@example.test', 'cover@example.test']);
    expect(s1.rep_names).toEqual(['On Leave', 'Cover Rep']);
    expect(s1.leave_coverage_added_reps).toEqual([{ covering_rep_email: 'cover@example.test', covering_rep_name: 'Cover Rep', leave_rep_email: 'leave@example.test', leave_end_date: '2026-12-31' }]);
    // The on-leave rep is NOT removed and the other store is untouched.
    expect(env.records('StoreCatalog').find((s) => s.id === 's2').leave_coverage_added_reps).toBeUndefined();
  });

  it('a covering rep already in the pool (any case) is not duplicated, but the coverage is still tracked', async () => {
    const { env, fn } = await setup('assignLeaveCoverage', { user: staff.salesManager(), users, data: { StoreCatalog: stores() } });
    await fn.call(body({ store_coverage: [{ store_number: '7002', covering_rep_email: 'cover@example.test' }] }));
    const s2 = env.records('StoreCatalog').find((s) => s.id === 's2');
    expect(s2.representative_emails).toEqual(['leave@example.test', 'Cover@Example.test']);
    expect(s2.leave_coverage_added_reps).toHaveLength(1);
  });

  it('is idempotent: running the same assignment twice leaves one pool entry and one tracking entry', async () => {
    const { env, fn } = await setup('assignLeaveCoverage', { user: staff.salesManager(), users, data: { StoreCatalog: stores() } });
    await fn.call(body());
    await fn.call(body());
    const s1 = env.records('StoreCatalog').find((s) => s.id === 's1');
    expect(s1.representative_emails).toEqual(['leave@example.test', 'cover@example.test']);
    expect(s1.leave_coverage_added_reps).toHaveLength(1);
  });

  it('skips self-coverage, unknown stores and incomplete entries; uses the posted covering name when given', async () => {
    const { env, fn } = await setup('assignLeaveCoverage', { user: staff.salesManager(), users, data: { StoreCatalog: stores() } });
    const res = await fn.call(body({
      coverage_end_date: undefined,
      store_coverage: [
        { store_number: '7001', covering_rep_email: 'LEAVE@example.test' },
        { store_number: '9999', covering_rep_email: 'cover@example.test' },
        { store_number: '7001' },
        { store_number: '7001', covering_rep_email: 'temp@example.test', covering_rep_name: 'Temp Rep' },
      ],
    }));
    expect(res.json).toMatchObject({ store_covered_count: 1, coverage_end_date: null });
    const s1 = env.records('StoreCatalog').find((s) => s.id === 's1');
    expect(s1.representative_emails).toEqual(['leave@example.test', 'temp@example.test']);
    expect(s1.rep_names).toEqual(['On Leave', 'Temp Rep']);
    expect(s1.leave_coverage_added_reps[0].leave_end_date).toBeNull();
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S8: an anonymous caller cannot add their address to a store\'s lead-routing pool', async () => {
    const { env, fn } = await setup('assignLeaveCoverage', { users, data: { StoreCatalog: stores() } });
    const res = await fn.call(body({ store_coverage: [{ store_number: '7001', covering_rep_email: 'outsider@attacker.example' }] }), { anonymous: true });
    expect([401, 403]).toContain(res.status);
    expect(env.records('StoreCatalog').find((s) => s.id === 's1').representative_emails).not.toContain('outsider@attacker.example');
  });
});
