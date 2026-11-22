/**
 * Module covered: base44/shared/soldQuoteDocuments.ts — the SharePoint export
 * of a SOLD quote (4 generated PDFs + signed contract + attachments) and the
 * parts of its HTML builders the findings tests do not reach.
 *
 * Findings: M9 (four contract renderings; this is the SharePoint one — the
 * contract/scope/summary money figures are already pinned in
 * tests/findings/contractRouting-M4-M9 and contractTotals-M30-M29-M6-M12).
 * M19 context: the finished-materials PO totals only total_allowance.
 *
 * Plain English: when a job is sold, its documents are filed in the region's
 * SharePoint site under Consultant / Customer. These tests check the folder
 * names are cleaned of characters SharePoint rejects, the right site and
 * library are found, re-uploading an existing file is treated as done, a
 * failed upload is reported without stopping the others, and the materials PO
 * shows every line and the right allowance total.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createFakeBase44, activate, deactivate } from '../harness/index.js';
import {
  SHAREPOINT_LIBRARY_NAME, REGION_TO_SITE, formatCurrency, sanitizeSharePointName, getSharePointDrive,
  uploadFileToSharePoint, htmlToPdf, buildScopeHtml, buildContractHtml, buildFinishedMaterialsPOHtml,
  buildSummaryHtml, buildQuoteFolderPath, generateAllPdfs, uploadSoldQuoteDocuments,
} from '../../base44/shared/soldQuoteDocuments.ts';

afterEach(() => { deactivate(); vi.restoreAllMocks(); });

const graphEnv = () => {
  const env = createFakeBase44({ secrets: { DOCRAPTOR_API_KEY: 'test-docraptor-key' } });
  activate(env);
  return env;
};

describe('names and paths', () => {
  it('formatCurrency: en-CA, two decimals, thousands separators, missing -> $0.00', () => {
    expect(formatCurrency(11300)).toBe('$11,300.00');
    expect(formatCurrency(0.005)).toBe('$0.01');
    expect(formatCurrency(undefined)).toBe('$0.00');
    expect(formatCurrency(-250.5)).toBe('$-250.50');
  });

  it('sanitizeSharePointName strips forbidden characters and collapses spaces', () => {
    expect(sanitizeSharePointName('Smith & Sons: "Kitchen" #2 / 50% ~ {x}')).toBe('Smith Sons Kitchen 2 50 x');
    expect(sanitizeSharePointName('  Test   Customer  ')).toBe('Test Customer');
    expect(sanitizeSharePointName('***')).toBe('Unassigned');
    expect(sanitizeSharePointName(undefined)).toBe('Unassigned');
  });

  it('buildQuoteFolderPath is Consultant/Customer, falling back to quote number then id', () => {
    expect(buildQuoteFolderPath({ sales_rep_name: 'Rep: One', customer_name: 'Test/Customer' })).toBe('Rep One/TestCustomer');
    expect(buildQuoteFolderPath({ quote_number: 'Q-100' })).toBe('Unassigned/Q-100');
    expect(buildQuoteFolderPath({ id: 'abc123' })).toBe('Unassigned/abc123');
  });

  it('only the four mapped regions have a SharePoint site', () => {
    expect(Object.keys(REGION_TO_SITE)).toEqual(['Ontario', 'British Columbia', 'Calgary', 'Edmonton']);
    expect(SHAREPOINT_LIBRARY_NAME).toBe('3.0 Sales');
  });
});

describe('getSharePointDrive', () => {
  const wire = (env, { tenant = 'tenant.sharepoint.com', siteId = 'site-1', drives = [{ id: 'd1', name: 'Documents' }, { id: 'd2', name: '3.0 Sales' }] } = {}) => {
    env.onFetch('https://graph.microsoft.com/v1.0/sites/root', () => ({ json: tenant ? { siteCollection: { hostname: tenant } } : {} }));
    env.onFetch(/\/sites\/tenant\.sharepoint\.com:\/sites\//, () => ({ json: siteId ? { id: siteId } : {} }));
    env.onFetch(/\/sites\/site-1\/drives/, () => ({ json: { value: drives } }));
  };

  it('resolves tenant -> region site -> "3.0 Sales" library id, with the bearer token on every call', async () => {
    const env = graphEnv();
    wire(env);
    expect(await getSharePointDrive('tok', 'British Columbia')).toBe('d2');
    const calls = env.fetchCalls(/graph\.microsoft\.com/);
    expect(calls.map((c) => c.url)).toEqual([
      'https://graph.microsoft.com/v1.0/sites/root',
      'https://graph.microsoft.com/v1.0/sites/tenant.sharepoint.com:/sites/TriCoastBritishColumbia',
      'https://graph.microsoft.com/v1.0/sites/site-1/drives',
    ]);
    expect(calls.every((c) => c.headers.authorization === 'Bearer tok')).toBe(true);
  });

  it('an unmapped region (e.g. Quebec, Red Deer) is refused before any call', async () => {
    const env = graphEnv();
    await expect(getSharePointDrive('tok', 'Quebec')).rejects.toThrow('No SharePoint site mapped for region: Quebec');
    await expect(getSharePointDrive('tok', 'Red Deer')).rejects.toThrow(/No SharePoint site mapped/);
    expect(env.fetchCalls()).toHaveLength(0);
  });

  it('explains which step failed: tenant, site, or library (listing the libraries it saw)', async () => {
    let env = graphEnv();
    wire(env, { tenant: null });
    await expect(getSharePointDrive('tok', 'Ontario')).rejects.toThrow('Could not resolve SharePoint tenant');
    deactivate();
    env = graphEnv();
    wire(env, { siteId: null });
    await expect(getSharePointDrive('tok', 'Ontario')).rejects.toThrow('Could not find site: TriCoastOntario');
    deactivate();
    env = graphEnv();
    wire(env, { drives: [{ id: 'd1', name: 'Documents' }] });
    await expect(getSharePointDrive('tok', 'Calgary')).rejects.toThrow('Could not find "3.0 Sales" library in site: TriCoastCalgary. Available: ["Documents"]');
  });
});

describe('uploadFileToSharePoint / htmlToPdf', () => {
  it('PUTs the bytes to drive/root:/folder/file:/content and returns the item', async () => {
    const env = graphEnv();
    env.onFetch(/\/drives\/d2\/root:/, () => ({ status: 201, json: { id: 'item-1', name: 'x.pdf' } }));
    const r = await uploadFileToSharePoint('tok', 'd2', 'Rep One/Test Customer', 'Q-1 summary.pdf', new Uint8Array([1, 2]), 'application/pdf');
    expect(r).toEqual({ id: 'item-1', name: 'x.pdf' });
    const [call] = env.fetchCalls(/\/drives\/d2/);
    expect(call.method).toBe('PUT');
    expect(call.headers['content-type']).toBe('application/pdf');
    // CURRENT BEHAVIOUR: the folder path is encoded as ONE segment ("/" -> %2F).
    expect(call.url).toBe('https://graph.microsoft.com/v1.0/drives/d2/root:/Rep%20One%2FTest%20Customer/Q-1%20summary.pdf:/content');
  });

  it('a 409 / nameAlreadyExists is treated as already uploaded; other errors throw with the body', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const env = graphEnv();
    env.onFetch(/a\.pdf/, () => ({ status: 409, body: 'conflict' }));
    env.onFetch(/b\.pdf/, () => ({ status: 400, body: '{"error":{"code":"nameAlreadyExists"}}' }));
    env.onFetch(/c\.pdf/, () => ({ status: 500, body: 'server down' }));
    expect(await uploadFileToSharePoint('t', 'd', 'f', 'a.pdf', new Uint8Array(), 'application/pdf')).toEqual({ id: null, name: 'a.pdf', skipped: true });
    expect(await uploadFileToSharePoint('t', 'd', 'f', 'b.pdf', new Uint8Array(), 'application/pdf')).toEqual({ id: null, name: 'b.pdf', skipped: true });
    await expect(uploadFileToSharePoint('t', 'd', 'f', 'c.pdf', new Uint8Array(), 'application/pdf')).rejects.toThrow('Failed to upload c.pdf: server down');
  });

  it('htmlToPdf posts the HTML to DocRaptor with the key from the environment (production mode)', async () => {
    const env = graphEnv();
    const buf = await htmlToPdf('<p>hi</p>', 'Q-1-summary.pdf');
    expect(new TextDecoder().decode(buf)).toBe('%PDF-1.4 fake');
    const [call] = env.fetchCalls(/docraptor/);
    expect(call.json).toEqual({ user_credentials: 'test-docraptor-key', doc: { document_content: '<p>hi</p>', name: 'Q-1-summary.pdf', document_type: 'pdf', test: false } });
    env.onFetch(/docraptor/, () => ({ status: 422, body: 'bad html' }));
    await expect(htmlToPdf('<p>', 'x.pdf')).rejects.toThrow('DocRaptor error: 422 – bad html');
  });
});

describe('HTML builders — parts not pinned elsewhere', () => {
  it('scope document orders trades by construction order and keeps unknown trades out of the grouped list', () => {
    const html = buildScopeHtml(
      { subtotal: 1000, tax_amount: 130, total: 1130, tax_rate: 13, renovation_type: 'Bathroom', customer_name: 'Test Customer' },
      [
        { line_item_name: 'Paint walls', service_type: 'Painting' },
        { line_item_name: 'Remove tub', service_type: 'Demolition', quantity: 2, description: 'Haul away' },
        { line_item_name: 'Mystery', service_type: 'Unlisted' },
        { line_item_name: '' },
      ],
      [{ material: 'Tile', unit_price: 4.5 }, { material: 'Vanity', material_allowance: 600 }, { material: 'Free', unit_price: 0 }, { unit_price: 9 }],
    );
    expect(html.indexOf('>Demolition<')).toBeLessThan(html.indexOf('>Painting<'));
    expect(html).toContain('<strong>Remove tub (×2)</strong> – <span style="color:#555;font-weight:400">Haul away</span>');
    // CURRENT BEHAVIOUR: a trade outside CONSTRUCTION_ORDER is silently dropped from the scope list.
    expect(html).not.toContain('Mystery');
    expect(html).toContain('unit price $4.50');
    expect(html).toContain('allowance $600.00');
    expect(html).not.toContain('>Free<');
  });

  it('scope document shows notes and optional items with line breaks, and no material table when there are none', () => {
    const html = buildScopeHtml({ notes: 'Line 1\nLine 2', optional_line_items: 'Heated floor\nNiche' }, [], []);
    expect(html).toContain('<p>Line 1<br/>Line 2</p>');
    expect(html).toContain('<p>Heated floor<br/>Niche</p>');
    expect(html).not.toContain('Material Allowances');
  });

  it('contract: material rows use quantity × unit price, else quantity × allowance; empty list says so', () => {
    const html = buildContractHtml({ total: 1130, subtotal: 1000, tax_amount: 130, store_number: '7001', store_name: 'Test Store' },
      [{ line_item_name: 'Install', description: 'Tile floor' }],
      [{ material: 'Tile', sku: 'T1', quantity: 10, unit_price: 4.5 }, { material: 'Vanity', quantity: 0, material_allowance: 600 }]);
    expect(html).toContain('<tr><td>10</td><td>T1</td><td><strong>Tile</strong></td><td>$45.00 (Unit Price)</td></tr>');
    // M13 pattern: quantity 0 is billed as 1.
    expect(html).toContain('<tr><td>1</td><td></td><td><strong>Vanity</strong></td><td>$600.00 (Allowance)</td></tr>');
    expect(html).toContain('Install – Tile floor<br>');
    expect(html).toContain('Test Store #7001');
    expect(buildContractHtml({}, [], [])).toContain('No materials listed.');
  });

  it('finished-materials PO lists each material and totals total_allowance only', () => {
    const html = buildFinishedMaterialsPOHtml(
      { quote_number: 'Q-9', customer_name: 'Test Customer', customer_address: '1 Test St', store_number: '7001', quote_date: '2026-11-02T12:00:00Z' },
      [
        { material: 'Tile', sku: 'T1', store: 'HD 7001', quantity: 10, unit_price: 4.5, material_allowance: 0, total_allowance: 45 },
        { material: 'Vanity', quantity: 1, material_allowance: 600, total_allowance: 600 },
        { sku: 'no-name' },
      ],
    );
    expect(html.match(/<tr style="background:/g)).toHaveLength(2);
    expect(html).toContain('>Total Allowance</td>');
    expect(html).toContain('$645.00');
    expect(html).toContain('Store #: 7001');
    expect(html).toContain('1 Test St');
    expect(html).toContain('>—</td>'); // missing SKU / store shown as a dash
    const empty = buildFinishedMaterialsPOHtml({}, []);
    expect(empty).toContain('No materials on this quote');
    expect(empty).not.toContain('Store #');
  });

  it('summary shows management fee only when positive and prefers the customer record region', () => {
    const q = { quote_number: 'Q-1', service_total: 5000, material_total: 2000, management_fee: 500, subtotal: 7000, tax_rate: 13, tax_amount: 910, total: 7910, region: 'Ontario', store_name: 'Store', store_number: '1' };
    const html = buildSummaryHtml(q, { region: 'British Columbia' });
    expect(html).toContain('<span class="label">Management Fee</span><span class="value">$500.00</span>');
    expect(html).toContain('<span class="value">British Columbia</span>');
    expect(html).toContain('<span class="value">Store #1</span>');
    expect(buildSummaryHtml({ ...q, management_fee: 0 })).not.toContain('Management Fee');
    expect(buildSummaryHtml({ ...q, management_fee: 0, region: '' })).not.toContain('>Region<');
  });
});

describe('generateAllPdfs / uploadSoldQuoteDocuments', () => {
  it('generates the four PDFs named after the quote number', async () => {
    const env = graphEnv();
    const pdfs = await generateAllPdfs({ total: 100 }, [], [], null, 'Q-77');
    expect(Object.keys(pdfs)).toEqual(['Q-77-summary.pdf', 'Q-77-quote.pdf', 'Q-77-contract.pdf', 'Q-77-finished-materials-po.pdf']);
    expect(env.fetchCalls(/docraptor/).map((c) => c.json.doc.name).sort()).toEqual(
      ['Q-77-contract.pdf', 'Q-77-finished-materials-po.pdf', 'Q-77-quote.pdf', 'Q-77-summary.pdf']);
  });

  it('uploads PDFs, the signed contract and attachments; one failure is reported, the rest still upload', async () => {
    const env = graphEnv();
    env.onFetch('https://files.example.test/signed.pdf', () => ({ body: 'SIGNED' }));
    env.onFetch('https://files.example.test/photo.jpg', () => ({ body: 'JPG' }));
    env.onFetch('https://files.example.test/missing.jpg', () => ({ status: 404, body: '' }));
    // Later responders win, so the generic one goes first.
    env.onFetch(/root:/, () => ({ json: { id: 'ok' } }));
    env.onFetch(/root:.*bad\.pdf/, () => ({ status: 500, body: 'disk full' }));
    const pdfs = { 'Q-1-summary.pdf': new Uint8Array([1]), 'bad.pdf': new Uint8Array([2]) };
    const r = await uploadSoldQuoteDocuments('tok', 'd2', 'Rep/Cust', { signed_contract_url: 'https://files.example.test/signed.pdf' }, pdfs, [
      { id: 'a1', file_url: 'https://files.example.test/photo.jpg', file_name: 'photo.jpg', file_type: 'image/jpeg' },
      { id: 'a2', file_url: 'https://files.example.test/missing.jpg' },
      { id: 'a3' },
    ], 'Q-1');
    expect(r).toEqual({ pdfs: 1, contract: true, attachments: 1, errors: ['bad.pdf: Failed to upload bad.pdf: disk full'] });
    const puts = env.fetchCalls((c) => c.method === 'PUT').map((c) => decodeURIComponent(c.url.split('root:/')[1]));
    expect(puts.sort()).toEqual(['Rep/Cust/Q-1-signed-contract.pdf:/content', 'Rep/Cust/Q-1-summary.pdf:/content', 'Rep/Cust/bad.pdf:/content', 'Rep/Cust/photo.jpg:/content'].sort());
    const jpg = env.fetchCalls((c) => c.method === 'PUT' && c.url.includes('photo.jpg'))[0];
    expect(jpg.headers['content-type']).toBe('image/jpeg');
  });

  it('a throwing signed-contract download or attachment upload is recorded as an error', async () => {
    const env = graphEnv();
    env.onFetch('https://files.example.test/signed.pdf', () => new TypeError('network'));
    env.onFetch('https://files.example.test/a.bin', () => ({ body: 'BIN' }));
    env.onFetch(/root:.*attachment-a9/, () => ({ status: 500, body: 'nope' }));
    const r = await uploadSoldQuoteDocuments('tok', 'd', 'F', { signed_contract_url: 'https://files.example.test/signed.pdf' }, {}, [
      { id: 'a9', file_url: 'https://files.example.test/a.bin' },
    ], 'Q-2');
    expect(r.contract).toBe(false);
    expect(r.attachments).toBe(0);
    expect(r.errors).toEqual(['signed-contract: network', 'attachment undefined: Failed to upload attachment-a9: nope']);
    const put = env.fetchCalls((c) => c.method === 'PUT')[0];
    expect(put.headers['content-type']).toBe('application/octet-stream');
  });
});
