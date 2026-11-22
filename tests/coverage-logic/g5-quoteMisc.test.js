// @vitest-environment jsdom
/**
 * Modules covered: src/lib/quoteSortOptions.js, src/lib/quoteVersionLink.js,
 * src/lib/quoteDiscussion.js, src/lib/quotePreviewVisibility.js,
 * src/lib/quoteTemplateFiles.js, src/lib/quoteCsvExport.js, src/lib/dedupeLabels.js,
 * src/lib/vendorList.js
 * Findings: D7 context (customer links tied to a frozen sent version),
 * NEW-G5-7 (CSV "Sold Date" column holds the quote date).
 *
 * Plain English: job lists sort by updated / created / sold / start date or
 * quote number. Customer links point at a frozen snapshot token and fall back
 * to the live link if the snapshot cannot be made. Discussion comments notify
 * earlier participants and @mentions (never the author) by in-app
 * notification and email. The Flooring & Wall "additional ..." supplier lines
 * are hidden from the preview. Quote template files are validated and
 * normalised. The Quote Builder's financial CSV is checked to the cent: its
 * "Sold Date" column is filled from quote_date, and the 12.5% Home Depot fee
 * and the profit formula (no commission deducted) are pinned for the owner.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({
  invoke: vi.fn(), snapFilter: vi.fn(), commentFilter: vi.fn(), commentCreate: vi.fn(), notifCreate: vi.fn(), vendorList: vi.fn(),
}));
vi.mock('@/api/base44Client', () => ({
  base44: {
    functions: { invoke: (...a) => h.invoke(...a) },
    entities: {
      QuoteSendSnapshot: { filter: (...a) => h.snapFilter(...a) },
      QuoteComment: { filter: (...a) => h.commentFilter(...a), create: (...a) => h.commentCreate(...a) },
      Notification: { create: (...a) => h.notifCreate(...a) },
      Vendor: { list: (...a) => h.vendorList(...a) },
    },
  },
}));

import { QUOTE_SORT_OPTIONS, sortQuotesByMode } from '@/lib/quoteSortOptions';
import { buildVersionedQuoteUrl, createSentVersionLink, getLatestSentVersionToken, getLatestSentVersionUrl } from '@/lib/quoteVersionLink';
import { addQuoteComment } from '@/lib/quoteDiscussion';
import { isFlooringWallGroup, isHiddenFlooringAdditionalLine } from '@/lib/quotePreviewVisibility';
import { TEMPLATE_RENO_TYPES, parseTemplateFileText, normalizeTemplateRecord, downloadTemplateFile } from '@/lib/quoteTemplateFiles';
import { exportQuoteCsv } from '@/lib/quoteCsvExport';
import { labelKey, buildCanonicalLookup, dedupeLabels } from '@/lib/dedupeLabels';
import { fetchAllVendors } from '@/lib/vendorList';

const ORIGIN = window.location.origin;
beforeEach(() => { Object.values(h).forEach(fn => fn.mockReset()); });

describe('sortQuotesByMode', () => {
  const q = [
    { id: 'a', updated_date: '2026-11-03T10:00:00Z', created_date: '2026-10-01', sold_date: '2026-11-01', job_start_date: '2026-12-10', quote_number: 'Q-1002' },
    { id: 'b', updated_date: '2026-11-05T10:00:00Z', created_date: '2026-09-01', job_start_date: null, quote_number: 'Q-1001' },
    { id: 'c', created_date: '2026-10-15', sold_date: '2026-11-10', job_start_date: '2026-12-01' },
  ];
  const ids = (mode) => sortQuotesByMode(q, mode).map(x => x.id).join('');
  it.each([
    ['updated_desc', 'bac'], ['updated_asc', 'cab'], ['created_desc', 'cab'], ['created_asc', 'bac'],
    ['sold_desc', 'cab'], ['sold_asc', 'bac'], ['start_asc', 'cab'], ['quote_asc', 'cba'], ['quote_desc', 'abc'], ['unknown', 'bac'],
  ])('%s -> %s', (mode, order) => {
    expect(ids(mode)).toBe(order);
  });
  it('does not mutate the input; 9 options', () => {
    sortQuotesByMode(q, 'quote_asc');
    expect(q.map(x => x.id).join('')).toBe('abc');
    expect(QUOTE_SORT_OPTIONS).toHaveLength(9);
  });
});

describe('quoteVersionLink', () => {
  it('builds frozen and legacy links', () => {
    expect(buildVersionedQuoteUrl('q1', 'tok')).toBe(`${ORIGIN}/public-quote/q1/tok`);
    expect(buildVersionedQuoteUrl('q1')).toBe(`${ORIGIN}/public-quote/q1`);
  });
  it('createSentVersionLink returns the snapshot link', async () => {
    h.invoke.mockResolvedValue({ data: { token: 'abc', version_number: 3 } });
    expect(await createSentVersionLink('q1', { channel: 'sms', recipients: ['+1'], hideMaterialPricing: 'yes' }))
      .toEqual({ url: `${ORIGIN}/public-quote/q1/abc`, token: 'abc', versionNumber: 3 });
    expect(h.invoke).toHaveBeenCalledWith('createQuoteSendSnapshot', { quote_id: 'q1', channel: 'sms', recipients: ['+1'], hide_material_pricing: false });
  });
  it('createSentVersionLink accepts a bare response; falls back to the live link without a token or on error', async () => {
    h.invoke.mockResolvedValueOnce({ token: 't2' });
    expect((await createSentVersionLink('q1')).token).toBe('t2');
    h.invoke.mockResolvedValueOnce({ data: {} });
    expect(await createSentVersionLink('q1')).toEqual({ url: `${ORIGIN}/public-quote/q1`, token: null });
    h.invoke.mockImplementationOnce(async () => { throw new Error('down'); });
    expect(await createSentVersionLink('q1')).toEqual({ url: `${ORIGIN}/public-quote/q1`, token: null });
    expect(await createSentVersionLink('')).toEqual({ url: '', token: null });
  });
  it('latest sent version token / url', async () => {
    h.snapFilter.mockResolvedValueOnce({ items: [{ token: 'latest' }] });
    expect(await getLatestSentVersionUrl('q1')).toBe(`${ORIGIN}/public-quote/q1/latest`);
    expect(h.snapFilter).toHaveBeenCalledWith({ quote_id: 'q1' }, { sort: '-version_number', limit: 1 });
    h.snapFilter.mockResolvedValueOnce({ items: [] });
    expect(await getLatestSentVersionToken('q1')).toBeNull();
    h.snapFilter.mockImplementationOnce(async () => { throw new Error('x'); });
    expect(await getLatestSentVersionToken('q1')).toBeNull();
    expect(await getLatestSentVersionToken(null)).toBeNull();
  });
});

describe('addQuoteComment', () => {
  it('notifies previous participants and mentions, never the author', async () => {
    h.commentFilter.mockResolvedValue([
      { author_email: 'pm@example.test' }, { author_email: 'me@example.test' }, { author_email: '' }, { author_email: 'pm@example.test' },
    ]);
    h.commentCreate.mockResolvedValue({ id: 'c1' });
    h.invoke.mockImplementation(async (_n, p) => { if (p.to === 'sched@example.test') throw new Error('mail down'); });
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const long = 'x'.repeat(300);
    const r = await addQuoteComment({
      quoteId: 'q9', user: { email: 'me@example.test', full_name: 'Me Rep' }, message: long,
      mentionedEmails: ['sched@example.test', 'me@example.test'],
    });
    expect(r).toEqual({ id: 'c1' });
    expect(h.commentFilter).toHaveBeenCalledWith({ quote_id: 'q9' }, 'created_date', 200);
    expect(h.commentCreate).toHaveBeenCalledWith({
      quote_id: 'q9', author_email: 'me@example.test', author_name: 'Me Rep', author_role: 'user', message: long,
      mentioned_emails: ['sched@example.test', 'me@example.test'],
    });
    expect(h.notifCreate.mock.calls.map(c => [c[0].user_email, c[0].type, c[0].message.length])).toEqual([
      ['pm@example.test', 'comment', 'Me Rep commented: '.length + 150],
      ['sched@example.test', 'mention', 200],
    ]);
    const mails = h.invoke.mock.calls.map(c => [c[1].to, c[1].subject]);
    expect(mails).toEqual([
      ['pm@example.test', 'New comment on a job discussion'],
      ['sched@example.test', 'You were mentioned in a job discussion'],
    ]);
    expect(h.invoke.mock.calls[0][1].body).toContain(`${ORIGIN}/quote/q9`);
    expect(err).toHaveBeenCalledTimes(1);
    err.mockRestore();
  });
  it('first comment with no mentions notifies nobody; name falls back to email', async () => {
    h.commentFilter.mockResolvedValue([]);
    h.commentCreate.mockResolvedValue({ id: 'c2' });
    await addQuoteComment({ quoteId: 'q1', user: { email: 'a@example.test', role: 'admin' }, message: 'hi' });
    expect(h.commentCreate.mock.calls[0][0]).toMatchObject({ author_name: 'a@example.test', author_role: 'admin', mentioned_emails: [] });
    expect(h.notifCreate).not.toHaveBeenCalled();
  });
});

describe('quotePreviewVisibility', () => {
  it('recognises the group label variants', () => {
    expect(isFlooringWallGroup('Flooring and Wall Install')).toBe(true);
    expect(isFlooringWallGroup(' floor & wall install ')).toBe(true);
    expect(isFlooringWallGroup('Flooring')).toBe(false);
    expect(isFlooringWallGroup(null)).toBe(false);
  });
  it('hides "additional" lines only in that group, any description field', () => {
    expect(isHiddenFlooringAdditionalLine({ service_type: 'Floor and Wall Install', labour_description: 'Additional plywood' })).toBe(true);
    expect(isHiddenFlooringAdditionalLine({ service_type_en: 'Flooring & Wall', service_type: 'Plancher et mur', scope_description: 'ADDITIONAL underlay' })).toBe(true);
    expect(isHiddenFlooringAdditionalLine({ category: 'Flooring and Wall', line_item_name: 'Tile install' })).toBe(false);
    expect(isHiddenFlooringAdditionalLine({ category: 'Plumbing', description: 'Additional valve' })).toBe(false);
    expect(isHiddenFlooringAdditionalLine({ description: 'Additional' }, 'Flooring and Wall Install')).toBe(true);
    expect(isHiddenFlooringAdditionalLine(null)).toBe(false);
  });
});

describe('quoteTemplateFiles', () => {
  it('parseTemplateFileText: object, array, {templates}, errors', () => {
    expect(parseTemplateFileText('{"name":"A"}')).toEqual([{ name: 'A' }]);
    expect(parseTemplateFileText('[{"name":"A"},{"name":"B"}]')).toHaveLength(2);
    expect(parseTemplateFileText('{"templates":[{"name":"C"}]}')).toEqual([{ name: 'C' }]);
    expect(() => parseTemplateFileText('{oops')).toThrow('Not a valid JSON file');
    expect(() => parseTemplateFileText('42')).toThrow('No template found in this file');
  });
  it('normalizeTemplateRecord: worked example with money parsing', () => {
    const r = normalizeTemplateRecord({
      name: ' Tub swap ', renovation_type: 'Tub to Shower Conversion', description: null,
      service_lines: [
        { category: 'Labour', unit_price: '$1,250.50', quantity: '2', is_optional: 1 },
        { line_item_name: '', service_type: '', category: '' },
        null,
        { line_item_name: 'Valve', unit_price: 'n/a', quantity: 'x' },
      ],
      material_lines: [{ sku: '1000123', unit_price: 19.99 }, { material: '' }],
      management_fee_enabled: 'yes', materials_markup_pct: '55%', is_global: 0,
    });
    expect(r).toEqual({ ok: true, template: {
      name: 'Tub swap', renovation_type: 'Tub to Shower Conversion', description: '',
      service_lines: [
        { category: 'Labour', service_type: 'Labour', line_item_name: 'Labour', description: '', unit_price: 1250.5, quantity: 2, is_optional: true },
        { category: '', service_type: '', line_item_name: 'Valve', description: '', unit_price: 0, quantity: 1, is_optional: false },
      ],
      material_lines: [{ material: '1000123', sku: '1000123', unit_price: 19.99, quantity: 1, source: '', description: '' }],
      management_fee_enabled: true, materials_markup_pct: 55, is_global: false,
    } });
  });
  it('normalizeTemplateRecord: validation errors and fallback renovation type', () => {
    expect(normalizeTemplateRecord(null)).toEqual({ ok: false, error: 'Not a template' });
    expect(normalizeTemplateRecord({ name: '' })).toEqual({ ok: false, error: 'Missing template name' });
    expect(normalizeTemplateRecord({ name: 'X', renovation_type: 'Roof' })).toEqual({ ok: false, error: 'Missing renovation type' });
    expect(normalizeTemplateRecord({ name: 'X', renovation_type: 'Roof' }, { fallbackRenovationType: 'Powder Room' }))
      .toEqual({ ok: false, error: 'No service or material lines' });
    expect(normalizeTemplateRecord({ name: 'X', service_lines: [{ category: 'Tile' }] }, { fallbackRenovationType: 'Tile Install' }).template.renovation_type).toBe('Tile Install');
    expect(TEMPLATE_RENO_TYPES).toHaveLength(8);
  });
});

describe('file downloads (template JSON and quote CSV)', () => {
  let blobs; let clicks; const RealBlob = globalThis.Blob;
  beforeEach(() => {
    blobs = []; clicks = [];
    globalThis.Blob = class { constructor(parts, opts) { this.text = parts.join(''); this.type = opts?.type; blobs.push(this); } };
    URL.createObjectURL = vi.fn(() => 'blob:fake');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { clicks.push(this.download); });
  });
  afterEach(() => { globalThis.Blob = RealBlob; vi.restoreAllMocks(); });

  it('downloadTemplateFile writes the template JSON with a slug filename', () => {
    downloadTemplateFile({ name: 'Tub -> Shower (Std)', renovation_type: 'Tub to Shower Conversion' });
    expect(clicks).toEqual(['tub-shower-std-.json']);
    expect(JSON.parse(blobs[0].text)).toEqual({
      name: 'Tub -> Shower (Std)', renovation_type: 'Tub to Shower Conversion', description: '', service_lines: [], material_lines: [],
      management_fee_enabled: false, materials_markup_pct: 0, is_global: false,
    });
    expect(blobs[0].type).toBe('application/json');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake');
    expect(document.querySelectorAll('a').length).toBe(0);
    downloadTemplateFile({});
    expect(clicks[1]).toBe('quote-template.json');
  });

  const csvRow = () => blobs[0].text.split('\n')[1].slice(1, -1).split('","');
  const sample = () => ({
    quote: { quote_number: 'Q-2001', customer_name: 'Test "Cust"', sales_rep_name: 'Rep', quote_date: '2026-10-01', sold_date: '2026-10-20', store_number: 7001, district: 'D1' },
    report: { labour_cost: 4000, plumbing_cost: 1200.5, electrical_cost: 0, hvac_cost: 300, payment_1_amount: 4520, payment_1_date: '2026-10-21' },
    totals: { materialTotal: 2000, subtotal: 15000, total: 16950 },
    commission: { amount: 1125 },
  });

  it('exportQuoteCsv worked example to the cent', () => {
    exportQuoteCsv(sample());
    const r = csvRow();
    expect(r).toHaveLength(26);
    expect(r[0]).toBe('Q-2001');
    expect(r[1]).toBe('Test ""Cust""');
    expect(r[4]).toBe('15000.00');
    expect(r[7]).toBe('No');
    expect(r[9]).toBe('16950.00');
    expect(r[10]).toBe('1875.00');           // HD fee 12.5% of 15,000
    expect(r[12]).toBe('7.50%');             // 1,125 / 15,000
    expect(r[17]).toBe('5624.50');           // 15000 - (4000+1200.50+0+300+2000) - 1875
    expect(r[18]).toBe('37.50%');
    expect(r.slice(20, 26)).toEqual(['4520.00', '2026-10-21', '0.00', '', '0.00', '']);
    expect(clicks[0]).toMatch(/^quote-Q-2001-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(blobs[0].text.split('\n')[0]).toContain('"HD % 12.5"');
  });
  it('add-on quote, zero subtotal and missing costs', () => {
    const s = sample();
    s.quote.parent_quote_id = 'p1';
    s.report = {};
    s.totals = { subtotal: 0, total: 0 };
    s.commission = { amount: 0 };
    exportQuoteCsv(s);
    const r = csvRow();
    expect(r[7]).toBe('Yes');
    expect([r[12], r[17], r[18], r[19]]).toEqual(['0.00%', '0.00', '0.00%', '0.00']);
    expect(r[5]).toBe('7001');
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G5-7: the "Sold Date" column holds the sold date', () => {
    // quoteCsvExport.js:38 writes quote.quote_date under the "Sold Date" header.
    exportQuoteCsv(sample());
    expect(csvRow()[3]).toBe('2026-10-20');
  });
  it('pins today: "Sold Date" is the quote date', () => {
    exportQuoteCsv(sample());
    expect(csvRow()[3]).toBe('2026-10-01');
  });
  it('CURRENT BEHAVIOUR — pending owner decision: HD fee fixed at 12.5% of subtotal; profit does not deduct commission', () => {
    exportQuoteCsv(sample());
    const r = csvRow();
    expect(Number(r[17])).toBeCloseTo(15000 - 7500.5 - 1875, 2); // commission 1,125 not subtracted
  });
});

describe('dedupeLabels', () => {
  it('labelKey normalises case and whitespace', () => {
    expect(labelKey('  Add ons /  Custom Finishes ')).toBe('add ons / custom finishes');
    expect(labelKey(null)).toBe('');
  });
  it('dedupeLabels prefers a title-cased variant and keeps first-seen order', () => {
    expect(dedupeLabels(['add ons / custom finishes', 'Plumbing', '', null, 'Add ons /  Custom Finishes', 'plumbing', ' '])).toEqual(['Add ons /  Custom Finishes', 'Plumbing']);
  });
  it('buildCanonicalLookup maps any variant to the canonical label', () => {
    const lookup = buildCanonicalLookup(['tile', 'Tile', 'HVAC', null, '  ', 'hvac']);
    expect(lookup('TILE')).toBe('Tile');
    expect(lookup(' hvac ')).toBe('HVAC');
    expect(lookup('Glass')).toBe('Glass');
    expect(lookup('')).toBe('');
  });
});

describe('fetchAllVendors', () => {
  it('pages with the cursor, de-duplicates by id', async () => {
    h.vendorList
      .mockResolvedValueOnce({ items: [{ id: 'v1', name: 'A' }, { id: 'v2', name: 'B' }], next_cursor: 'c1' })
      .mockResolvedValueOnce({ items: [{ id: 'v2', name: 'B' }, { id: 'v3', name: 'C' }, { name: 'no id' }], next_cursor: null });
    expect((await fetchAllVendors()).map(v => v.id)).toEqual(['v1', 'v2', 'v3']);
    expect(h.vendorList.mock.calls).toEqual([[{ sort: 'name', limit: 200 }], [{ sort: 'name', limit: 200, cursor: 'c1' }]]);
  });
  it('stops on an empty page even if a cursor comes back, and on a null result', async () => {
    h.vendorList.mockResolvedValueOnce({ items: [], next_cursor: 'again' });
    expect(await fetchAllVendors()).toEqual([]);
    expect(h.vendorList).toHaveBeenCalledTimes(1);
    h.vendorList.mockResolvedValueOnce(null);
    expect(await fetchAllVendors()).toEqual([]);
  });
});
