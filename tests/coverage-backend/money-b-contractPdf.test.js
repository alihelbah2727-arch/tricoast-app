// Functions covered: getContractPdfUrl (DocRaptor stubbed through the harness
//   fetch guard), base44/shared/pdfEmail.ts escapeHtml
// Finding IDs: M7 (archived signed contract is not what was signed), S11 (contract PDFs by quote id, no login, paid render per call),
//   D37 (frozen signed PDF built on first view from live data), M4 ("Alberta"
//   gets the Ontario contract), M12 (instalments that don't add up), M2/M30 (BC
//   tax lines — owner rule 1), NEW-B11 (manual total override ignored on the
//   archived contract), NEW-B12 (escapeHtml is a no-op).
//
// Plain English: this function renders the contract PDF a customer or staff
// member downloads, and once both signatures are on the quote it freezes that
// PDF as the "signed contract" and serves the frozen copy forever after. The
// tests check which regional contract form is used, the money printed on it
// (totals, tax lines, payment schedule), the freeze-once behaviour, and failures.
import { describe, expect, it } from 'vitest';
import { setup, useHarness } from './_helpers.js';
import { escapeHtml } from '../../base44/shared/pdfEmail.ts';

useHarness();

const SECRETS = { DOCRAPTOR_API_KEY: 'dr_test_key' };
const q = (o = {}) => ({
  id: 'q1', quote_number: 'TC-9001', customer_name: 'Test Customer', customer_email: 'customer@example.test',
  customer_phone: '555-0100', customer_address: '1 Test Street', region: 'Ontario', renovation_type: '3PC Bathroom',
  subtotal: 10000, tax_amount: 1300, total: 11300, sales_rep_name: 'Test Rep', status: 'Sent', ...o,
});
const lines = () => ({
  ServiceLineItem: [
    { quote_id: 'q1', line_item_name: 'Demolition', description: 'Remove tub and tile', service_type: 'Demolition' },
    { quote_id: 'q1', line_item_name: 'Old parent mirror', service_type: 'AFS Service Archive' },
  ],
  MaterialLineItem: [
    { quote_id: 'q1', material: 'Porcelain Tile', sku: 'SKU-T1', quantity: 40, material_allowance: 3.5 },
    { quote_id: 'q1', material: 'Archived tile', source: 'AFS Archive', quantity: 1, material_allowance: 99 },
  ],
});
const render = async (quote, { data = lines(), callOpts = {} } = {}) => {
  const { env, fn } = await setup('getContractPdfUrl', { secrets: SECRETS, data: { Quote: [quote], ...data } });
  const res = await fn.call({ quote_id: quote.id }, callOpts);
  const html = env.fetchCalls('docraptor.com')[0]?.json?.doc?.document_content || '';
  return { env, fn, res, html };
};
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');

describe('getContractPdfUrl — input and failures', () => {
  it('400 without quote_id, 404 for an unknown quote (no DocRaptor job either way)', async () => {
    const { env, fn } = await setup('getContractPdfUrl', { secrets: SECRETS, data: {} });
    expect((await fn.call({})).status).toBe(400);
    expect((await fn.call({ quote_id: 'nope' })).status).toBe(404);
    expect(env.fetchCalls()).toEqual([]);
  });

  it('a DocRaptor error becomes a 500 with the details', async () => {
    const { env, fn } = await setup('getContractPdfUrl', { secrets: SECRETS, data: { Quote: [q()] } });
    env.onFetch('docraptor.com', () => ({ status: 422, body: 'Invalid document' }));
    const res = await fn.call({ quote_id: 'q1' });
    expect(res.status).toBe(500);
    expect(res.json).toMatchObject({ error: 'PDF generation failed', details: 'Invalid document' });
  });
});

describe('getContractPdfUrl — Ontario (default) contract', () => {
  it('renders the customer, lines, totals and the 40/40/20 schedule, and returns the PDF as base64', async () => {
    const { res, html, env } = await render(q());
    expect(res.status).toBe(200);
    expect(res.json.file_name).toBe('contract-TC-9001.pdf');
    expect(Buffer.from(res.json.pdf_base64, 'base64').toString()).toBe('%PDF-1.4 fake');
    const call = env.fetchCalls('docraptor.com')[0].json;
    expect(call).toMatchObject({ user_credentials: 'dr_test_key', doc: { type: 'pdf', test: false } });
    expect(html).toContain('<title>Home Services Proposal and Agreement</title>');
    const t = text(html);
    expect(t).toContain('Test Customer');
    expect(t).toContain('Demolition – Remove tub and tile');
    expect(t).not.toContain('Old parent mirror');
    expect(t).not.toContain('Archived tile');
    expect(t).toMatch(/40 SKU-T1 Porcelain Tile \$140\.00/);
    expect(t).toContain('SUB TOTAL $10,000.00 GST / HST $1,300.00 TOTAL $11,300.00');
    expect(t).toContain('$4,520.00 $4,520.00 $2,260.00 $11,300.00');
    // Unsigned: nothing is frozen or written.
    expect(env.integrationCalls('UploadFile')).toEqual([]);
    expect(env.writes()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG M12: the printed instalments add up to the printed total ($10,000.01)', async () => {
    const { html } = await render(q({ subtotal: 8849.57, tax_amount: 1150.44, total: 10000.01 }));
    const t = text(html);
    const m = t.match(/\$([\d,.]+) \$([\d,.]+) \$([\d,.]+) \$10,000\.01/);
    const cents = m.slice(1, 4).map((v) => Math.round(Number(v.replace(/,/g, '')) * 100));
    expect(cents.reduce((a, b) => a + b, 0)).toBe(1000001);
  });

  // NEW-B11: the archived/downloaded contract prints quote.total
  // (getContractPdfUrl/entry.ts:48) and ignores manual_total_override, which
  // every other money path treats as the agreed price (cf. M10 for Quote Preview).
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-B11: a manual total override of $11,000 is the total printed on the contract', async () => {
    const { html } = await render(q({ manual_total_override: 11000 }));
    expect(text(html)).toContain('TOTAL $11,000.00');
  });
});

describe('getContractPdfUrl — regional and Tile forms', () => {
  it('Tile Install uses the Cera Stone single-payment contract (full total due at signing)', async () => {
    const { html } = await render(q({ renovation_type: 'Tile Install', subtotal: 5000, tax_amount: 650, total: 5650 }));
    expect(html).toContain('<title>Tile Installation — Proposal and Agreement</title>');
    const t = text(html);
    expect(t).toContain('Cerastone LTD');
    expect(t).toContain('TOTAL $5,650.00');
    expect(t).not.toContain('$2,260.00');
  });

  it('Calgary gets the Alberta form with 5% GST', async () => {
    const { html } = await render(q({ region: 'Calgary', subtotal: 10000, tax_amount: 500, total: 10500 }));
    expect(html).toContain('<title>Alberta — Home Services Proposal and Agreement</title>');
    expect(text(html)).toContain('GST/TPS (5%) $500.00');
  });

  it('Quebec uses the French contract', async () => {
    const { html } = await render(q({ region: 'Québec' }));
    expect(html).toContain('<html lang="fr">');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG M4: a quote in region "Alberta" gets the Alberta contract, not the Ontario one', async () => {
    const { html } = await render(q({ region: 'Alberta', subtotal: 10000, tax_amount: 500, total: 10500 }));
    expect(html).toContain('<title>Alberta — Home Services Proposal and Agreement</title>');
  });
});

describe('CURRENT BEHAVIOUR — pending owner decision: BC tax lines on the contract (owner rule 1, M2/M30)', () => {
  it('BC prints GST as 5% of subtotal and PST as stored tax minus GST', async () => {
    const { html } = await render(q({ region: 'British Columbia', subtotal: 10000, tax_amount: 1200, total: 11200 }));
    expect(html).toContain('<title>British Columbia — Installation Services Proposal and Agreement</title>');
    const t = text(html);
    expect(t).toContain('GST (5%) $500.00 PST (7%) $700.00');
    expect(t).toContain('TOTAL PAYABLE PRICE $11,200.00 PAYMENT UPON COMPLETION $2,240.00');
  });

  it('a BC quote taxed at 5% (the quote-side rate) prints PST $0.00', async () => {
    const { html } = await render(q({ region: 'Victoria', subtotal: 10000, tax_amount: 500, total: 10500 }));
    expect(text(html)).toContain('GST (5%) $500.00 PST (7%) $0.00');
  });

  it('a BC quote with $0 stored tax prints $500 GST + $700 PST that are not in the $10,000 total', async () => {
    const { html } = await render(q({ region: 'Kelowna', subtotal: 10000, tax_amount: 0, total: 10000 }));
    const t = text(html);
    expect(t).toContain('GST (5%) $500.00 PST (7%) $700.00');
    expect(t).toContain('TOTAL PAYABLE PRICE $10,000.00');
  });
});

describe('getContractPdfUrl — signed contract freeze', () => {
  const signed = (o = {}) => q({ status: 'Sold', customer_signature: 'data:image/png;base64,AAAA', rep_signature: 'data:image/png;base64,BBBB', customer_signature_date: '2026-11-02', ...o });

  it('serves an existing frozen copy without rendering again', async () => {
    const { res, env } = await render(signed({ signed_contract_url: 'https://fake-files.test/frozen.pdf' }));
    expect(res.json).toEqual({ file_url: 'https://fake-files.test/frozen.pdf' });
    expect(env.fetchCalls()).toEqual([]);
  });

  it('freezes on the first view after both signatures, then serves that copy (one paid render only)', async () => {
    const { res, env, fn } = await render(signed());
    const [upload] = env.integrationCalls('UploadFile');
    expect(upload.args.file.name).toBe('signed-contract-TC-9001.pdf');
    const stored = env.records('Quote')[0].signed_contract_url;
    expect(stored).toMatch(/^https:\/\/fake-files\.test\/.+signed-contract-TC-9001\.pdf$/);
    expect(res.json).toEqual({ file_url: stored });
    const again = await fn.call({ quote_id: 'q1' });
    expect(again.json).toEqual({ file_url: stored });
    expect(env.fetchCalls('docraptor.com')).toHaveLength(1);
  });

  it('only one signature: nothing is frozen', async () => {
    const { env, res } = await render(signed({ rep_signature: null }));
    expect(res.json.pdf_base64).toEqual(expect.any(String));
    expect(env.writes('Quote')).toEqual([]);
  });

  it('a failed upload still returns the PDF (base64) and leaves the quote unfrozen for the next view', async () => {
    const { env, fn } = await setup('getContractPdfUrl', {
      secrets: SECRETS, data: { Quote: [signed()] },
      integrations: { UploadFile: () => { throw new Error('storage down'); } },
    });
    const res = await fn.call({ quote_id: 'q1' });
    expect(res.json.pdf_base64).toEqual(expect.any(String));
    expect(env.records('Quote')[0].signed_contract_url).toBeUndefined();
  });

  it('the Calgary (Alberta) frozen copy embeds both signature images', async () => {
    const { html } = await render(signed({ region: 'Calgary' }));
    expect(html).toContain("src='data:image/png;base64,AAAA'");
    expect(html).toContain("src='data:image/png;base64,BBBB'");
  });

  // M7: the Ontario branch prints blank signature lines; the frozen "signed contract" has no signatures.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG M7: the frozen Ontario signed contract shows the customer and rep signatures', async () => {
    const { html } = await render(signed());
    expect(html).toContain('data:image/png;base64,AAAA');
    expect(html).toContain('data:image/png;base64,BBBB');
  });

  // M7: optional items are printed as contracted scope; an add-on is archived as a full 40/40/20 renovation agreement.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG M7: an optional line the customer did not take is not printed as contracted scope', async () => {
    const data = lines();
    data.ServiceLineItem.push({ quote_id: 'q1', line_item_name: 'Optional heated floor', is_optional: true });
    const { html } = await render(signed(), { data });
    expect(html).not.toContain('Optional heated floor');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG M7: a $2,000 change order (add-on) is not archived with a 40/40/20 renovation schedule', async () => {
    const { html } = await render(signed({ parent_quote_id: 'q0', subtotal: 1769.91, tax_amount: 230.09, total: 2000 }));
    expect(text(html)).not.toContain('$800.00 $800.00 $400.00');
  });

  // D37: the frozen copy is rendered at first view from LIVE line items, so an
  // edit made between signing and that first view lands in the "signed contract".
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D37: a line added after signing does not appear in the frozen signed contract', async () => {
    const data = lines();
    data.ServiceLineItem.push({ quote_id: 'q1', line_item_name: 'Added after signing', created_date: '2026-11-03T00:00:00.000Z' });
    const { html } = await render(signed(), { data });
    expect(html).not.toContain('Added after signing');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S11: an anonymous caller cannot download a customer\'s contract (and triggers no paid render)', async () => {
    const { res, env } = await render(q(), { callOpts: { anonymous: true } });
    expect([401, 403]).toContain(res.status);
    expect(env.fetchCalls('docraptor.com')).toEqual([]);
  });
});

// NEW-B12: escapeHtml in base44/shared/pdfEmail.ts:6 replaces "&" with "&",
// "<" with "<" and ">" with ">" — it escapes nothing. sendScopePDF and
// sendMaterialListEmail rely on it for customer/material text in their PDFs.
describe('pdfEmail.escapeHtml', () => {
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-B12: escapeHtml escapes <, > and &', () => {
    expect(escapeHtml('<b>Tom & Jerry</b>')).toBe('&lt;b&gt;Tom &amp; Jerry&lt;/b&gt;');
  });

  it('NEW-B12 current behaviour: markup passes through unchanged', () => {
    expect(escapeHtml('<img src=x onerror=alert(1)>')).toBe('<img src=x onerror=alert(1)>');
    expect(escapeHtml(undefined)).toBe('');
  });
});
