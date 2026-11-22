/**
 * Modules covered: src/lib/scopeOfWorkHtml.js, src/lib/buildGeneralLabourScope.js,
 * src/lib/tileInstallContract.js, src/lib/quoteFrench.js (translation call),
 * src/lib/quoteSections.js / quoteSectionsDisplay.js (remaining branches),
 * src/lib/quoteVersionSnapshot.js, src/lib/quoteSectionSync.js.
 * Findings: M1 / M6 / tax label (already pinned in tests/findings — not
 * repeated), M8 (tile contract is 100% on signing), D6 (scope "Quote Date"
 * printed a day early), NEW-G4-9 (tile contract always says "HST").
 *
 * Plain English: the customer scope of work lists the work in construction
 * order (Demolition before Plumbing ...), with quantities, material prices or
 * allowances and the totals; the "General Labour" print hides all prices and
 * excludes optional lines and AFS material changes. The tile-install contract
 * (Cera Stone) asks for 100% on signing and always labels the tax "HST", even
 * for a BC or Alberta customer (owner to confirm tile jobs are Ontario-only).
 * The "Save Version" snapshot is stored as a private file and read back from
 * either the file or the older inline fields. Saving renovation sections
 * updates existing ones in place, creates new ones and deletes removed ones.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';

vi.mock('@/api/base44Client', () => ({
  base44: {
    integrations: { Core: { InvokeLLM: vi.fn(), UploadPrivateFile: vi.fn(), CreateFileSignedUrl: vi.fn() } },
    entities: { QuoteSection: { create: vi.fn(async () => ({})), update: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) } },
  },
}));

import { base44 } from '@/api/base44Client';
import { CONSTRUCTION_ORDER } from '@/lib/quoteUtils';
import { buildScopeOfWorkHtml } from '@/lib/scopeOfWorkHtml';
import { buildGeneralLabourScopeHtml } from '@/lib/buildGeneralLabourScope';
import { buildTileInstallContractHTML, isTileInstall, CERA_STONE_LOGO_URL } from '@/lib/tileInstallContract';
import { translateQuoteToFrench, collectQuoteStrings, buildFrenchData } from '@/lib/quoteFrench';
import { newSectionId } from '@/lib/quoteSections';
import { sectionedRows } from '@/lib/quoteSectionsDisplay';
import { uploadQuoteVersionSnapshot, loadQuoteVersionSnapshot } from '@/lib/quoteVersionSnapshot';
import { syncQuoteSections } from '@/lib/quoteSectionSync';

const ORIGINAL_TZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Toronto'; });
afterAll(() => { process.env.TZ = ORIGINAL_TZ; });
beforeEach(() => { vi.clearAllMocks(); });

const pos = (html, s) => {
  const i = html.indexOf(s);
  if (i < 0) throw new Error(`missing: ${s}`);
  return i;
};

const quote = {
  quote_number: 'Q-2026-050', customer_name: 'Test Customer', customer_address: '1 Test St', customer_city: 'Brampton',
  customer_email: 'cust@example.test', sales_rep_name: 'Rep One', sales_rep_email: 'rep@example.test', sales_rep_phone: '555-0101',
  renovation_type: 'Bathroom', subtotal: 10000, tax_amount: 1300, total: 11300, tax_rate: 13,
};
const services = [
  { service_type: 'Plumbing', line_item_name: 'Install toilet', quantity: 2, description: 'Supply\nand install' },
  { service_type: 'Demolition', line_item_name: 'Remove tub', quantity: 1 },
  { service_type: 'Mystery Trade', line_item_name: 'Odd job' },
  { category: 'Plumbing', line_item_name: 'No service type' }, // dropped from the customer scope (needs service_type)
  { service_type: 'Plumbing' }, // no line name -> dropped
];
const materials = [
  { material: 'Vanity', description: '36in', unit_price: 899.5 },
  { material: 'Tile allowance', material_allowance: 4.25 },
  { material: 'Free sample' }, // no price, no allowance -> dropped
];

describe('scopeOfWorkHtml.buildScopeOfWorkHtml', () => {
  it('construction order, quantities, line breaks and the material price / allowance column', () => {
    const html = buildScopeOfWorkHtml({ ...quote, quote_date: '2026-03-15T12:00:00' }, services, materials);
    expect(pos(html, '>Demolition<')).toBeLessThan(pos(html, '>Plumbing<'));
    expect(html).toContain('<strong>Install toilet (×2)</strong>');
    expect(html).toContain('<strong>Remove tub</strong>');
    expect(html).toContain('Supply<br/>and install');
    expect(html).not.toContain('No service type');
    expect(html).not.toContain('Odd job'); // a section outside CONSTRUCTION_ORDER is dropped from the document
    expect(html).toContain('unit price $899.50');
    expect(html).toContain('4.25');
    expect(html).not.toContain('Free sample');
    expect(html).toContain('Material Allowances');
    expect(html).toContain('15-MAR-2026');
    expect(html).toContain('Brampton');
    expect(html).toContain('555-0101');
  });

  it('notes, after-sold notes and optional items are shown with line breaks', () => {
    const html = buildScopeOfWorkHtml({ ...quote, notes: 'a\nb', after_sold_notes: 'c', optional_line_items: 'd\ne' }, [], []);
    expect(html).toContain('<p>a<br/>b</p>');
    expect(html).toContain('After Sold Notes');
    expect(html).toContain('<p>d<br/>e</p>');
    expect(html).not.toContain('Material Allowances');
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: should the scope document drop services outside the construction order?', () => {
    it('a "Mystery Trade" line is silently left off the customer scope of work', () => {
      const html = buildScopeOfWorkHtml(quote, [{ service_type: 'Mystery Trade', line_item_name: 'Odd job' }], []);
      expect(html).not.toContain('Odd job');
    });
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D6: a quote_date of "2026-03-15" prints 15-MAR-2026 in Toronto', () => {
    expect(buildScopeOfWorkHtml({ ...quote, quote_date: '2026-03-15' }, [], [])).toContain('15-MAR-2026');
  });
});

describe('buildGeneralLabourScope.buildGeneralLabourScopeHtml', () => {
  const svc = [
    { service_type: 'Plumbing', line_item_name: 'Install toilet', plumbing_description: 'Set toilet' },
    { category: 'Demolition', line_item_name: 'Remove tub', description: 'Remove and dispose' },
    { service_type: 'Painting', line_item_name: 'Paint', is_optional: true },
    { service_type: 'AFS Adjustment', line_item_name: 'Material change' },
    { is_custom: true, line_item_name: 'Custom shelf', description: 'Build shelf' },
    { line_item_name: 'No category' },
  ];
  const mats = [{ material: 'Vanity', description: '36in', unit_price: 900 }, { material: 'Tile' }, { source: 'AFS Archive', material: 'Archived' }, {}];

  it('no prices; optional, AFS material changes and uncategorised lines excluded; Custom grouped last', () => {
    const html = buildGeneralLabourScopeHtml({ ...quote, notes: 'n1\nn2', after_sold_notes: 'as' }, svc, mats);
    expect(pos(html, '>Demolition<')).toBeLessThan(pos(html, '>Plumbing<'));
    expect(pos(html, '>Plumbing<')).toBeLessThan(pos(html, '>Custom<'));
    expect(html).toContain('<li>Remove and dispose</li>');
    expect(html).toContain('<li>Set toilet</li>');
    expect(html).toContain('<li>Build shelf</li>');
    expect(html).not.toContain('Paint<');
    expect(html).not.toContain('Material change');
    expect(html).not.toContain('No category');
    expect(html).toContain('<li>Vanity – 36in</li>');
    expect(html).toContain('<li>Tile</li>');
    expect(html).not.toContain('Archived');
    expect(html).not.toMatch(/\$\d/);
    expect(html).not.toContain('11,300');
    expect(html).toContain('n1<br>n2');
    expect(html).toContain('After Sold Notes');
    expect(html).toContain('General Labour Scope – Q-2026-050');
  });

  it('merged quotes: one header per source; duplicate renovation types split into #1 / #2 halves', () => {
    const merged = [
      { service_type: 'Demolition', line_item_name: 'A', source_renovation_type: 'Bathroom' },
      { service_type: 'Plumbing', line_item_name: 'B', source_renovation_type: 'Bathroom' },
      { service_type: 'Demolition', line_item_name: 'C', source_renovation_type: 'Kitchen' },
    ];
    const html = buildGeneralLabourScopeHtml({ ...quote, quote_date: '2026-03-15T12:00:00' }, merged, [],
      [{ renovation_type: 'Bathroom' }, { renovation_type: 'Bathroom' }, { renovation_type: 'Kitchen' }, null]);
    expect(html).toContain('Bathroom #1');
    expect(html).toContain('Bathroom #2');
    expect(html).toContain('>Kitchen<');
    // A goes to #1, B to #2 (Bathroom lines split in halves)
    expect(pos(html, 'Bathroom #1')).toBeLessThan(pos(html, '<li>A</li>'));
    expect(pos(html, '<li>A</li>')).toBeLessThan(pos(html, 'Bathroom #2'));
    expect(pos(html, 'Bathroom #2')).toBeLessThan(pos(html, '<li>B</li>'));
    expect(html).toContain('March 15, 2026');
  });

  it('a bare quote still renders (no dates, no customer extras)', () => {
    const html = buildGeneralLabourScopeHtml({ quote_number: 'Q-1' });
    expect(html).toContain('Quote Date: </div>');
    expect(html).not.toContain('Allowances');
  });
});

describe('tileInstallContract.buildTileInstallContractHTML', () => {
  const tileQuote = { ...quote, renovation_type: 'Tile Install', subtotal: 2000, tax_amount: 260, total: 2260 };
  const tileServices = [
    { service_type: 'Flooring', line_item_name: 'Lay tile', description: '- Level floor\n- Lay tile\nnot a bullet' },
    { service_type: 'Demolition', line_item_name: 'Remove old tile', description: 'Line one\nLine two' },
    { line_item_name: 'Extra' },
  ];
  const tileMats = [{ material: 'Porcelain', sku: 'P-1', unit_price: 3.5, quantity: 40 }, { material: 'Grout allowance', material_allowance: 25, quantity: 2 }];

  it('Cera Stone branding, 100% due on signing, sorted scope with bullets and material prices', () => {
    expect(isTileInstall(tileQuote)).toBe(true);
    expect(isTileInstall(quote)).toBe(false);
    expect(isTileInstall(null)).toBe(false);
    const html = buildTileInstallContractHTML(tileQuote, tileServices, tileMats);
    expect(html).toContain(CERA_STONE_LOGO_URL);
    expect(html).toContain('Due upon Signing — Payment (100%)');
    expect(html).toContain('SUB TOTAL 2,000.00');
    expect(html).toContain('TOTAL 2,260.00');
    expect(pos(html, '>Demolition<')).toBeLessThan(pos(html, '>Flooring<'));
    expect(html).toContain('>Level floor</li>');
    expect(html).not.toContain('not a bullet'); // only bullet lines are kept once a description has bullets
    expect(html).toContain('Line one<br/>Line two');
    expect(html).toContain('140.00 (Unit Price)');
    expect(html).toContain('50.00 (Allowance)');
    expect(html).toContain('>Services<'); // uncategorised line
  });

  it('merged tile contract lists the source quotes and their totals', () => {
    const html = buildTileInstallContractHTML(tileQuote, [
      { service_type: 'Flooring', line_item_name: 'A', source_quote_id: 's1' },
      { service_type: 'Demolition', line_item_name: 'B', source_quote_id: 's2', description: '• Bullet B' },
    ], [], null, [{ id: 's1', quote_number: 'Q-1', renovation_type: 'Tile Install', total: 1130 }, { id: 's2', quote_number: 'Q-2', total: 1130 }]);
    expect(html).toContain('TILE INSTALL #1');
    expect(html).toContain('<strong>Tile Install</strong> (Q-1): 1,130.00');
    expect(html).toContain('<strong>Q-2</strong> (Q-2): 1,130.00');
    expect(html).toContain('>Bullet B</li>');
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: tile-install tax label outside Ontario (NEW-G4-9)', () => {
    it('a BC tile customer is shown "HST" (BC has GST + PST, not HST)', () => {
      const html = buildTileInstallContractHTML({ ...tileQuote, region: 'British Columbia' }, [], []);
      expect(html).toContain('<br>HST 260.00');
    });
  });
});

describe('quoteFrench.translateQuoteToFrench', () => {
  it('sends every string once and keeps only non-empty French strings', async () => {
    base44.integrations.Core.InvokeLLM.mockResolvedValueOnce(JSON.stringify({ Bathroom: 'Salle de bain', QUOTATION: '  ', Notes: 42 }));
    const map = await translateQuoteToFrench({ quote: { renovation_type: 'Bathroom' }, mergedRenoLabel: 'Merged' });
    expect(map).toEqual({ Bathroom: 'Salle de bain' });
    const call = base44.integrations.Core.InvokeLLM.mock.calls[0][0];
    expect(call.prompt).toContain('Canadian French');
    expect(call.response_json_schema.required).toContain('Merged');
  });

  it('an object reply is used as-is; an unparsable string reply gives no translations', async () => {
    base44.integrations.Core.InvokeLLM.mockResolvedValueOnce({ Bathroom: 'Salle de bain' });
    expect(await translateQuoteToFrench({ quote: { renovation_type: 'Bathroom' } })).toMatchObject({ Bathroom: 'Salle de bain' });
    base44.integrations.Core.InvokeLLM.mockResolvedValueOnce('not json');
    expect(await translateQuoteToFrench({ quote: {} })).toEqual({});
  });

  it('collects materials, source-quote types and notes; French copies of materials and sources', () => {
    const strings = collectQuoteStrings({
      quote: { notes: 'Note A' }, materials: [{ material: 'Vanity', description: 'White' }], sourceQuotes: [{ renovation_type: 'Kitchen' }, null],
    });
    expect(strings).toEqual(expect.arrayContaining(['Note A', 'Vanity', 'White', 'Kitchen']));
    const fr = buildFrenchData(
      { quote: null, materials: [{ material: 'Vanity' }], sourceQuotes: [{ renovation_type: 'Kitchen' }], mergedRenoLabel: 'Kitchen' },
      { Vanity: 'Meuble-lavabo', Kitchen: 'Cuisine' },
    );
    expect(fr.quote).toBe(null);
    expect(fr.materials[0].material).toBe('Meuble-lavabo');
    expect(fr.sourceQuotes[0].renovation_type).toBe('Cuisine');
    expect(fr.mergedRenoLabel).toBe('Cuisine');
    const fr2 = buildFrenchData({ services: [{ service_type: 'Mystery', category: null }] }, { Mystery: 'Mystère' });
    expect(fr2.services[0].service_type).toBe('Mystère');
    expect(fr2.services[0].category).toBe(null);
  });
});

describe('quoteSections / quoteSectionsDisplay remaining branches', () => {
  it('new section ids are unique even within the same millisecond', () => {
    const a = newSectionId();
    const b = newSectionId();
    expect(a).toMatch(/^sec-[0-9a-z]+-\d+$/);
    expect(a).not.toBe(b);
  });

  it('sectionedRows with no sections renders the rows plainly; non-arrays render nothing', () => {
    expect(sectionedRows([{ n: 1 }, { n: 2 }], (r) => `<${r.n}>`, () => 'H')).toBe('<1><2>');
    expect(sectionedRows(null, () => 'x', () => 'H')).toBe('');
  });
});

describe('quoteVersionSnapshot', () => {
  it('upload stores {quote, services, materials} as a private JSON file and returns its uri', async () => {
    base44.integrations.Core.UploadPrivateFile.mockResolvedValueOnce({ data: { file_uri: 'private://snap-1' } });
    const uri = await uploadQuoteVersionSnapshot({ quote: { id: 'q' }, services: [{ id: 's' }] });
    expect(uri).toBe('private://snap-1');
    const { file } = base44.integrations.Core.UploadPrivateFile.mock.calls[0][0];
    expect(file.type).toBe('application/json');
    expect(JSON.parse(await file.text())).toEqual({ quote: { id: 'q' }, services: [{ id: 's' }], materials: [] });
  });

  it('upload without a uri back is an error', async () => {
    base44.integrations.Core.UploadPrivateFile.mockResolvedValueOnce({});
    await expect(uploadQuoteVersionSnapshot({})).rejects.toThrow('could not be stored');
  });

  it('load from a file uri via a 15-minute signed url', async () => {
    base44.integrations.Core.CreateFileSignedUrl.mockResolvedValueOnce({ signed_url: 'https://files.example.test/s' });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ quote: { total: 11300 }, services: [{ id: 1 }] })));
    try {
      const r = await loadQuoteVersionSnapshot({ payload_uri: 'private://snap-1' });
      expect(base44.integrations.Core.CreateFileSignedUrl).toHaveBeenCalledWith({ file_uri: 'private://snap-1', expires_in: 900 });
      expect(r).toEqual({ quoteSnapshot: { total: 11300 }, servicesSnapshot: [{ id: 1 }], materialsSnapshot: [] });
    } finally { fetchSpy.mockRestore(); }
  });

  it('load errors: no signed url, or the file fetch fails', async () => {
    base44.integrations.Core.CreateFileSignedUrl.mockResolvedValueOnce({});
    await expect(loadQuoteVersionSnapshot({ payload_uri: 'u' })).rejects.toThrow('could not be opened');
    base44.integrations.Core.CreateFileSignedUrl.mockResolvedValueOnce({ data: { signed_url: 'https://x.example.test' } });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('nope', { status: 404 }));
    try {
      await expect(loadQuoteVersionSnapshot({ payload_uri: 'u' })).rejects.toThrow('could not be opened');
    } finally { fetchSpy.mockRestore(); }
  });

  it('legacy inline versions parse their JSON fields, falling back on bad JSON', async () => {
    expect(await loadQuoteVersionSnapshot({ quote_snapshot: '{"total":5}', services_snapshot: '[1]', materials_snapshot: 'bad' }))
      .toEqual({ quoteSnapshot: { total: 5 }, servicesSnapshot: [1], materialsSnapshot: [] });
    expect(await loadQuoteVersionSnapshot(null)).toEqual({ quoteSnapshot: {}, servicesSnapshot: [], materialsSnapshot: [] });
    expect(await loadQuoteVersionSnapshot({ quote_snapshot: 'null' })).toMatchObject({ quoteSnapshot: {} });
  });
});

describe('quoteSectionSync.syncQuoteSections', () => {
  it('updates existing sections in place, creates new ones, deletes removed ones (delete errors ignored)', async () => {
    base44.entities.QuoteSection.delete.mockRejectedValueOnce(new Error('gone'));
    await syncQuoteSections({
      quoteId: 'q1',
      sections: [
        { section_id: 'sec-a', renovation_type: 'Bathroom', name: 'Main bath', is_collapsed: 1 },
        { section_id: 'sec-new' },
      ],
      existing: [{ id: 'r1', section_id: 'sec-a' }, { id: 'r2', section_id: 'sec-old' }, { id: 'r3', section_id: 'sec-older' }, { section_id: 'no-id' }, null],
    });
    expect(base44.entities.QuoteSection.update).toHaveBeenCalledWith('r1', {
      quote_id: 'q1', section_id: 'sec-a', renovation_type: 'Bathroom', name: 'Main bath', sort_order: 0, is_collapsed: true,
    });
    expect(base44.entities.QuoteSection.create).toHaveBeenCalledWith({
      quote_id: 'q1', section_id: 'sec-new', renovation_type: '', name: '', sort_order: 1, is_collapsed: false,
    });
    expect(base44.entities.QuoteSection.delete.mock.calls.map((c) => c[0]).sort()).toEqual(['r2', 'r3']);
  });

  it('re-running the same save creates nothing new (idempotent by section_id)', async () => {
    await syncQuoteSections({ quoteId: 'q1', sections: [{ section_id: 'a' }], existing: [{ id: 'r', section_id: 'a' }] });
    expect(base44.entities.QuoteSection.create).not.toHaveBeenCalled();
    expect(base44.entities.QuoteSection.delete).not.toHaveBeenCalled();
    await syncQuoteSections({ quoteId: 'q1', existing: null });
    expect(base44.entities.QuoteSection.update).toHaveBeenCalledTimes(1);
  });
});

it('CONSTRUCTION_ORDER puts Demolition before Plumbing (assumption used above)', () => {
  expect(CONSTRUCTION_ORDER.indexOf('Demolition')).toBeLessThan(CONSTRUCTION_ORDER.indexOf('Plumbing'));
});
