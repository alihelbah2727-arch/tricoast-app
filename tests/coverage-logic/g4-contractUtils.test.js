/**
 * Modules covered: src/lib/contractUtils.js (add-on / AFS change-order
 * contract, merged-quote and multi-section paths of the standard, Alberta, BC
 * and private contracts), compared with base44/shared/contractBuilders.ts
 * where the two copies should agree.
 * Findings: D6 (contract dates one day early — confirmed in BOTH copies),
 * M9 (browser/server drift; AFS layout agrees), M2/M3 family (BC GST/PST split),
 * NEW-G4-10 (private contract does not read a lower-case postal code).
 *
 * Plain English: these are the customer contracts. The AFS change-order
 * contract lists material changes and service changes separately, removed
 * items first (red), added next (green), credits in brackets ($500.00), with a
 * switch that hides service prices but keeps the totals. Merged quotes print
 * one band per source quote ("BATHROOM #1", "BATHROOM #2"). The Alberta, BC
 * and private contracts print the quote date with `new Date("YYYY-MM-DD")`, so
 * in Canada a March 15 quote prints as March 14 (D6), in the browser AND in the
 * server copy. The BC contract shows GST 5% of the subtotal and PST as the rest
 * of the stored tax; with no stored tax it invents a 7% PST that is not in the
 * total. The private contract only recognises upper-case postal codes.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  buildAddOnContractHTML, buildContractHTML, buildAlbertaContractHTML, buildBCContractHTML, buildPrivateContractHTML, isBC,
} from '@/lib/contractUtils';
import * as server from '../../base44/shared/contractBuilders.ts';

const ORIGINAL_TZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Toronto'; });
afterAll(() => { process.env.TZ = ORIGINAL_TZ; });

const pos = (html, s) => {
  const i = html.indexOf(s);
  if (i < 0) throw new Error(`missing: ${s}`);
  return i;
};

const base = {
  quote_number: 'Q-2026-077', customer_name: 'Test Customer', customer_phone: '555-0100', sales_rep_name: 'Rep One',
  subtotal: 10000, tax_amount: 1300, total: 11300, tax_rate: 13, region: 'Ontario',
};

// ---------------------------------------------------------------------------
describe('isBC', () => {
  it('BC and its sub-regions, any case / spacing', () => {
    expect(['British Columbia', ' bc ', 'Vancouver Mainland', 'vancouver - mainland', 'Victoria', 'KELOWNA'].every(isBC)).toBe(true);
    expect(['Ontario', 'Calgary', '', null, undefined].some(isBC)).toBe(false);
  });
});

describe('buildAddOnContractHTML — regular (non-AFS) add-on', () => {
  const q = { ...base, parent_quote_id: 'p1', renovation_type: 'Add-on', customer_address: '1 Test St, Brampton, ON, L6T 5J6', subtotal: 1000, tax_amount: 130, total: 1130 };
  const svc = [
    { line_item_name: 'Extra outlet', description: '- Run new circuit\n• Install outlet', total_price: 600 },
    { line_item_name: 'Extra light', scope_description: 'Install light after signing', unit_price: 400 },
    { line_item_name: 'Custom free item', is_custom: true, unit_price: 0 },
    { line_item_name: 'Optional', is_optional: true, total_price: 999 },
  ];

  it('one row per priced line with its own amount, address split, HST totals', () => {
    const html = buildAddOnContractHTML(q, svc, []);
    expect(html).toContain('600.00');
    expect(html).toContain('400.00');
    expect(html).not.toContain('999.00');
    expect(html).not.toContain('Custom free item'); // custom line with no price is not a row
    expect(html).toContain('Install light'); // "after signing" stripped from customer wording
    expect(html).not.toContain('after signing');
    expect(html).toContain('Reason for Change');
    expect(html).toContain('<span style="font-size:9px; color:#555;">City:</span> Brampton');
    expect(html).toContain('<span style="font-size:9px; color:#555;">Postal Code:</span> ON, L6T 5J6');
    expect(html).toContain('<strong>HST:</strong>');
    expect(html).toContain('1,130.00');
    expect(html).toContain('Credit Due:');
    // 2 main rows -> 2 blank filler rows to keep the form 4 rows tall
    expect((html.match(/padding:10px 6px;" colspan="4">&nbsp;/g) || []).length).toBe(2);
  });

  it('BC and Alberta add-ons are labelled GST', () => {
    expect(buildAddOnContractHTML({ ...q, region: 'Kelowna' }, svc, [])).toContain('<strong>GST:</strong>');
    expect(buildAddOnContractHTML({ ...q, region: 'Calgary' }, svc, [])).toContain('<strong>GST:</strong>');
  });

  it('signature passed at signing wins over the stored one', () => {
    const html = buildAddOnContractHTML({ ...q, customer_signature: 'data:image/png;base64,OLD', rep_signature: 'data:image/png;base64,REP' }, svc, [],
      { signatureDataUrl: 'data:image/png;base64,NEW', dateSigned: '2026-03-15' });
    expect(html).toContain('base64,NEW');
    expect(html).not.toContain('base64,OLD');
    expect(html).toContain('base64,REP');
    expect(html).toContain('2026-03-15');
  });
});

describe('buildAddOnContractHTML — AFS change order', () => {
  const afsQuote = { ...base, renovation_type: 'AFS Add-on', parent_quote_id: 'p1', customer_address: '1 Test St', subtotal: -150, tax_amount: -19.5, total: -169.5 };
  const afs = [
    { line_item_name: 'Added after signing: Epoxy grout', category: 'AFS Adjustment', quantity: 5, approved_unit_price: 15, total_price: 75, description: 'Upgrade (SKU: G-2) · per box || White epoxy' },
    { line_item_name: 'Removed after signing: Standard grout', category: 'AFS Adjustment', quantity: 5, approved_unit_price: 0, total_price: -50, description: 'Removed (SKU: n/a)' },
    { line_item_name: 'Tile price change', service_type: 'AFS Adjustment', quantity: 1, total_price: 25, description: 'Price change' },
    { line_item_name: 'Custom', category: 'AFS Adjustment', is_custom: true, total_price: 0, unit_price: 10, description: 'Customer-supplied shelf (SKU: S-1)' },
    { line_item_name: 'Removed service: Heated floor', category: 'AFS Service Adjustment', quantity: 1, total_price: -500, description: 'No heated floor || ignored' },
    { line_item_name: 'Added service: Niche', category: 'AFS Service Adjustment', quantity: 1, total_price: 300, unit_price: 300 },
  ];

  it('material section then service section; removals first (red), additions next (green); credits in brackets', () => {
    const html = buildAddOnContractHTML(afsQuote, afs, []);
    const mat = pos(html, 'MATERIAL CHANGES / ADD-ONS');
    const svc = pos(html, 'SERVICE LINE CHANGES / ADD-ONS');
    expect(mat).toBeLessThan(svc);
    // material order: removed, added, then neutral rows
    expect(pos(html, 'Removed : Standard grout')).toBeLessThan(pos(html, 'Added : Epoxy grout'));
    expect(pos(html, 'Added : Epoxy grout')).toBeLessThan(pos(html, 'Tile price change'));
    expect(html).toContain('style="color:#DC2626;"');
    expect(html).toContain('style="color:#059669;"');
    expect(html).toContain('($50.00)');
    expect(html).toContain('($500.00)');
    expect(html).toContain('-$169.50'); // the summary total keeps the minus-sign currency format
    // stripAfterSigning leaves a stray space: "Removed after signing: X" prints "Removed : X" (cosmetic)
    // SKU + material description detail under the material row (n/a SKU hidden)
    expect(html).toContain('SKU: G-2 &middot; Desc: White epoxy');
    expect(html).not.toContain('SKU: n/a');
    // custom row shows its description as the title
    expect(html).toContain('Customer-supplied shelf (SKU: S-1)');
    // service rows use the configurator wording (before " || ") and never show SKU detail
    expect(html).toContain('No heated floor');
    expect(html).not.toContain('ignored');
    // new price column: 15.00 for the epoxy, 0.00 shown for the removal, dash when no new price
    expect(html).toMatch(/Added : Epoxy grout[\s\S]*?15\.00/);
    expect(html).toMatch(/Tile price change[\s\S]*?—/);
    expect(html).toContain('New Price');
  });

  it('hiding service pricing keeps material prices and the summary totals', () => {
    const html = buildAddOnContractHTML({ ...afsQuote, afs_pricing_visible: false }, afs, []);
    expect(html).toContain('($50.00)'); // material credit still shown
    expect(html).not.toContain('($500.00)'); // service credit hidden
    expect(html).not.toContain('Credit Due:');
    expect(html).toContain('<strong>Sub Total:</strong>');
    expect(html).toContain('TOTAL PAYABLE<br>or CREDITED:</strong></td>');
  });

  it('service-only AFS with hidden pricing is a 2-column table', () => {
    const html = buildAddOnContractHTML({ ...afsQuote, afs_pricing_visible: false }, afs.slice(4), []);
    expect(html).toContain('colspan="2" style="background:#4a5568');
    expect(html).not.toContain('MATERIAL CHANGES');
  });

  it('browser and server copies agree on the AFS change-order rows (M9 passing check)', () => {
    const a = buildAddOnContractHTML(afsQuote, afs, []);
    const b = server.buildAddOnContractHTML(afsQuote, afs, []);
    for (const s of ['MATERIAL CHANGES / ADD-ONS', 'SERVICE LINE CHANGES / ADD-ONS', '($50.00)', '($500.00)', 'SKU: G-2 &middot; Desc: White epoxy']) {
      expect(a).toContain(s);
      expect(b).toContain(s);
    }
  });
});

// ---------------------------------------------------------------------------
const mergedSources = [
  { id: 's1', quote_number: 'Q-1', renovation_type: 'Bathroom', total: 5650 },
  { id: 's2', quote_number: 'Q-2', renovation_type: 'Bathroom', total: 5650 },
];
const mergedServices = [
  { service_type: 'Plumbing', line_item_name: 'Toilet', description: '- Remove toilet\n- Install toilet', source_quote_id: 's1', total_price: 1000 },
  { service_type: 'Demolition', line_item_name: 'Demo', source_quote_id: 's1', total_price: 500 },
  { service_type: 'Demolition', line_item_name: 'Demo 2', description: 'Line A\nLine B', source_quote_id: 's2', total_price: 500 },
];
const mergedMaterials = [
  { material: 'Vanity', sku: 'V-1', unit_price: 900, quantity: 1, source_quote_id: 's1' },
  { material: 'Tile allowance', material_allowance: 4, quantity: 50, source_quote_id: 's2', description: 'Porcelain' },
];

describe('buildContractHTML (standard) — merged and multi-section quotes', () => {
  it('merged: one band per source quote, sections in construction order, bullets, product list per source', () => {
    const html = buildContractHTML({ ...base, customer_address: '1 Test St' }, mergedServices, mergedMaterials, null, mergedSources);
    expect(html).toContain('BATHROOM #1');
    expect(html).toContain('BATHROOM #2');
    const b1 = pos(html, 'BATHROOM #1');
    expect(b1).toBeLessThan(pos(html, '>Demolition<'));
    expect(pos(html, '>Demolition<')).toBeLessThan(pos(html, '>Plumbing<'));
    expect(html).toContain('>Remove toilet</li>');
    expect(html).toContain('Line A<br/>Line B');
    expect(html).toContain('<strong>Bathroom</strong> (Q-1): 5,650.00');
    expect(html).toContain('>Bathroom #1</td>');
    expect(html).toContain('900.00 (Unit Price)');
    expect(html).toContain('200.00 (Allowance)');
  });

  it('two renovation sections print a band each with their own lines', () => {
    const svc = [
      { service_type: 'Demolition', line_item_name: 'Demo main', section_id: 'a', section_name: 'Main Bath', total_price: 100 },
      { service_type: 'Demolition', line_item_name: 'Demo ensuite', section_id: 'b', section_name: 'Ensuite', total_price: 100 },
    ];
    const mats = [{ material: 'M1', unit_price: 10, section_id: 'a', section_name: 'Main Bath' }, { material: 'M2', unit_price: 5, section_id: 'b' }];
    const html = buildContractHTML(base, svc, mats);
    expect(pos(html, 'Main Bath')).toBeLessThan(pos(html, 'Demo main'));
    expect(pos(html, 'Ensuite')).toBeLessThan(pos(html, 'Demo ensuite'));
    expect(html).toContain('Renovation 2'); // a section with no name in the materials table
  });

  it('notes print under the description', () => {
    expect(buildContractHTML({ ...base, notes: 'Gate code at office\nCall first' }, [], [])).toContain('Gate code at office<br/>Call first');
  });
});

describe('buildAlbertaContractHTML', () => {
  const ab = { ...base, region: 'Calgary', subtotal: 10000, tax_amount: 500, total: 10500 };

  it('legacy full address is split; city falls back to the region; province always AB', () => {
    const html = buildAlbertaContractHTML({ ...ab, customer_address: '1 Test St, Airdrie, AB, T4B 0A1' }, [], []);
    expect(html).toContain('<td colspan="3">1 Test St</td>');
    expect(html).toContain('<td class="lbl">CITY</td><td>Airdrie</td>');
    expect(html).toContain('<td class="lbl">POSTAL CODE</td><td>T4B 0A1</td>');
    const html2 = buildAlbertaContractHTML({ ...ab, customer_address: '1 Test St' }, [], []);
    expect(html2).toContain('<td class="lbl">CITY</td><td>Calgary</td>');
    expect(html2).toContain('<td class="lbl">PROVINCE</td><td>AB</td>');
    const html3 = buildAlbertaContractHTML({ ...ab, customer_address: '1 Test St', customer_city: 'Cochrane', customer_postal_code: 'T4C 1A1' }, [], []);
    expect(html3).toContain('<td class="lbl">CITY</td><td>Cochrane</td>');
    expect(html3).toContain('T4C 1A1');
  });

  it('merged Alberta contract groups scope and products by source quote', () => {
    const html = buildAlbertaContractHTML({ ...ab, quote_date: '2026-03-15T12:00:00' }, mergedServices, mergedMaterials, null, mergedSources);
    expect(html).toContain('BATHROOM #1');
    expect(html).toContain('>Remove toilet</li>');
    expect(html).toContain('Line A<br/>Line B');
    expect(html).toContain('>Bathroom #2</td>');
    expect(html).toContain('200.00'); // 50 x $4 allowance
    expect(html).toContain('<td class="lbl">DATE</td><td>2026-03-15</td>');
  });

  it('sectioned (non-merged) Alberta contract prints the section bands', () => {
    const svc = [
      { service_type: 'Demolition', line_item_name: 'Demo main', description: '- a\n- b', section_id: 'a', section_name: 'Main Bath' },
      { line_item_name: 'Demo ensuite', section_id: 'b', section_name: 'Ensuite' },
    ];
    const html = buildAlbertaContractHTML(ab, svc, [{ material: 'M', unit_price: 2, quantity: 3, section_id: 'a' }, { material: 'N', material_allowance: 7, section_id: 'b' }]);
    expect(pos(html, 'Main Bath')).toBeLessThan(pos(html, 'Ensuite'));
    expect(html).toContain('>Services<');
    expect(html).toContain('6.00');
    expect(html).toContain('7.00');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D6: an Alberta quote dated "2026-03-15" prints DATE 2026-03-15 (browser and server)', () => {
    const q = { ...ab, quote_date: '2026-03-15' };
    expect(buildAlbertaContractHTML(q, [], [])).toContain('<td class="lbl">DATE</td><td>2026-03-15</td>');
    expect(server.buildAlbertaContractHTML(q, [], [])).toContain('2026-03-15');
  });

  it('pins today: both copies print 2026-03-14 for a 2026-03-15 quote in Toronto', () => {
    const q = { ...ab, quote_date: '2026-03-15' };
    expect(buildAlbertaContractHTML(q, [], [])).toContain('<td class="lbl">DATE</td><td>2026-03-14</td>');
    expect(server.buildAlbertaContractHTML(q, [], [])).toContain('2026-03-14');
  });
});

describe('buildBCContractHTML', () => {
  const bc = { ...base, region: 'British Columbia', subtotal: 10000, tax_amount: 1200, total: 11200 };

  it('GST 5% of subtotal; PST = stored tax - GST', () => {
    const html = buildBCContractHTML(bc, [], []);
    expect(html).toContain('<td class="lbl">GST</td><td>500.00</td><td class="lbl">PST</td><td>700.00</td>');
    expect(buildBCContractHTML({ ...bc, tax_amount: 500, total: 10500 }, [], []))
      .toContain('<td class="lbl">GST</td><td>500.00</td><td class="lbl">PST</td><td>0.00</td>');
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: BC tax rate (5% table vs 12% contract wording) when no tax is stored', () => {
    it('stored tax $0 -> the contract derives PST 7% ($700) that is not in the $10,000 total', () => {
      const html = buildBCContractHTML({ ...bc, tax_amount: 0, total: 10000 }, [], []);
      expect(html).toContain('<td class="lbl">PST</td><td>700.00</td>');
    });
  });

  it('legacy address split, province BC, empty lists show placeholders', () => {
    const html = buildBCContractHTML({ ...bc, customer_address: '1 Test St, Surrey, BC, V3S 6N3' }, [], []);
    expect(html).toContain('<td class="lbl">CITY</td><td>Surrey</td><td class="lbl">PROVINCE</td><td>BC</td><td class="lbl">POSTAL CODE</td><td>V3S 6N3</td>');
    expect(html).toContain('No services listed.');
    expect(html).toContain('No purchased products listed.');
  });

  it('merged BC contract: scope rows and product rows per source quote', () => {
    const html = buildBCContractHTML(bc, mergedServices, mergedMaterials, null, mergedSources);
    expect(html).toContain('>BATHROOM #1</td>');
    expect(html).toContain('>Remove toilet</li>');
    expect(html).toContain('>Demo</td>'); // no description -> the line name
    expect(html).toContain('Porcelain</span>');
    expect(html).toContain('900.00');
  });

  it('non-merged BC rows: description when it differs from the name', () => {
    const html = buildBCContractHTML(bc, [{ line_item_name: 'Same', description: 'Same' }, { line_item_name: 'X', description: 'Different' }],
      [{ material: 'M', unit_price: 3, quantity: 2, description: 'Desc' }, { material: 'A', material_allowance: 9 }]);
    expect(html).toContain('>Same</td>');
    expect(html).toContain('>Different</td>');
    expect(html).toContain('6.00');
    expect(html).toContain('9.00');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D6: a BC quote dated "2026-03-15" prints that date', () => {
    expect(buildBCContractHTML({ ...bc, quote_date: '2026-03-15' }, [], [])).toContain('<td class="lbl">DATE</td><td>2026-03-15</td>');
  });
});

describe('buildPrivateContractHTML', () => {
  const pv = { ...base, region: '', is_private: true, renovation_type: 'Basement' };
  const addr = (customer_address, extra = {}) => buildPrivateContractHTML({ ...pv, customer_address, ...extra }, [], []);

  it('address parsing: 4 parts, 3 parts, 2 parts', () => {
    expect(addr('1 Test St, Brampton, ON, L6T 5J6')).toContain('<td class="label">Province:</td><td>ON</td>');
    expect(addr('1 Test St, Brampton, ON, L6T 5J6')).toContain('<td class="label">Postal:</td><td>L6T 5J6</td>');
    expect(addr('1 Test St, Brampton, ON L6T5J6')).toContain('<td class="label">Province:</td><td>ON</td>');
    expect(addr('1 Test St, Brampton, ON L6T5J6')).toContain('L6T5J6');
    expect(addr('1 Test St, Brampton, Ontario')).toContain('<td class="label">Province:</td><td>Ontario</td>');
    expect(addr('1 Test St, L6T 5J6')).toContain('<td class="label">Postal:</td><td>L6T 5J6</td>');
    expect(addr('1 Test St, Brampton, ON, L6T 5J6', { region: 'Ottawa' })).toContain('<td class="label">Province:</td><td>Ottawa</td>');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G4-10: a lower-case postal code "l6t 5j6" is read as the postal code', () => {
    expect(addr('1 Test St, Brampton, ON, l6t 5j6')).toContain('<td class="label">Postal:</td><td>l6t 5j6</td>');
  });

  it('description of work: services and materials as bullet lines; empty -> "To be confirmed."', () => {
    const html = buildPrivateContractHTML(pv, [{ line_item_name: 'Frame walls', description: '- Frame\n- Insulate' }],
      [{ material: 'Drywall', sku: 'D-1', description: '1/2in' }]);
    expect(html).toContain('• Frame; Insulate');
    expect(html).toContain('• Drywall (D-1) — 1/2in');
    expect(buildPrivateContractHTML(pv, [], [])).toContain('To be confirmed.');
  });

  it('merged private contract: one 【block】 per source with its services and materials', () => {
    const html = buildPrivateContractHTML(pv, mergedServices, mergedMaterials, null, mergedSources);
    expect(html).toContain('【Bathroom #1】');
    expect(html).toContain('【Bathroom #2】');
    expect(pos(html, '【Bathroom #1】')).toBeLessThan(pos(html, '• Vanity (V-1)'));
    expect(pos(html, '【Bathroom #2】')).toBeLessThan(pos(html, '• Tile allowance — Porcelain'));
  });

  it('multi-section private contract names each section', () => {
    const html = buildPrivateContractHTML(pv,
      [{ line_item_name: 'A', section_id: 'a', section_name: 'Basement' }, { line_item_name: 'B', section_id: 'b', section_name: 'Bar' }],
      [{ material: 'M', section_id: 'b' }]);
    expect(html).toContain('【Basement】');
    expect(html).toContain('【Bar】');
    expect(pos(html, '【Bar】')).toBeLessThan(pos(html, '• M'));
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D6: a private contract dated "2026-03-15" prints DATE 2026-03-15 (browser and server)', () => {
    const q = { ...pv, quote_date: '2026-03-15' };
    expect(buildPrivateContractHTML(q, [], [])).toContain('DATE: <strong>2026-03-15</strong>');
    expect(server.buildPrivateContractHTML(q, [], [])).toContain('2026-03-15');
  });

  it('pins today: 2026-03-15 prints as 2026-03-14 in Toronto; sold_date is the fallback', () => {
    expect(buildPrivateContractHTML({ ...pv, quote_date: '2026-03-15' }, [], [])).toContain('DATE: <strong>2026-03-14</strong>');
    expect(buildPrivateContractHTML({ ...pv, sold_date: '2026-04-02T15:00:00' }, [], [])).toContain('DATE: <strong>2026-04-02</strong>');
  });
});
