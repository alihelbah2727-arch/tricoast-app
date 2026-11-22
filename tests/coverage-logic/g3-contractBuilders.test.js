/**
 * Module covered: base44/shared/contractBuilders.ts (server copy of the
 * contract HTML, used for the sold/signed emails) — the parts the findings
 * tests do not reach: the AFS change-order layout, merged-quote contracts,
 * bullet descriptions and multi-section quotes on the Alberta / BC contracts,
 * and the private contract's address parsing and payment boxes.
 *
 * Findings:
 *  - M9 confirmed again: the browser AFS contract (src/lib/contractUtils.js)
 *    prints its line and total amounts without "$", the server copy with "$".
 *  - M12 pattern (each instalment rounded on its own) — not re-tested here.
 *  - NEW-G3-8: stripAfterSigning turns "Removed after signing: Niche" into
 *    "Removed : Niche" on the customer's change order (contractBuilders.ts:62,
 *    same helper in contractUtils.js).
 *  - NEW-G3-9: the PRIVATE contract prints four payment boxes — deposit 40 %,
 *    "Due Upon Start" 40 %, "Due Mid-Project" 40 % (p2 printed twice) and
 *    completion 20 % — 140 % of the total (contractBuilders.ts:1551-1559, same
 *    in contractUtils.js:1700-1708). What the private schedule should be is an
 *    owner question; that the boxes must add up to the total is not.
 *
 * Plain English: these tests read the contract a customer signs for a change
 * order (removed items first in red, added items in green, credits in
 * brackets, service prices hidden when the rep chooses), for a merged quote
 * (one band per renovation), and for a private job (address split into
 * street / city / province / postal code).
 */
import { describe, it, expect } from 'vitest';
import {
  buildAddOnContractHTML, buildContractHTML, buildAlbertaContractHTML, buildBCContractHTML,
  buildPrivateContractHTML, buildContractHTMLForQuote, isBC, CONSTRUCTION_ORDER,
} from '../../base44/shared/contractBuilders.ts';
import { buildAddOnContractHTML as browserAddOn } from '@/lib/contractUtils';

const text = (h) => h.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const between = (s, a, b) => s.slice(s.indexOf(a), b ? s.indexOf(b, s.indexOf(a)) : undefined);

const afsQuote = (over = {}) => ({
  renovation_type: 'AFS Add-on', parent_quote_id: 'p1', region: 'Ontario', subtotal: 300, tax_amount: 39, total: 339,
  customer_address: '1 Test St, Toronto, ON M5V 2T6', customer_name: 'Test Customer', customer_phone: '555-0100', sales_rep_name: 'Test Rep', ...over,
});
const afsServices = () => [
  { line_item_name: 'Added after signing: Heated floor', category: 'Labour', total_price: 500, quantity: 1, description: 'Heated floor mat' },
  { line_item_name: 'Removed after signing: Niche', category: 'Labour', total_price: -200, quantity: 1, approved_unit_price: 0 },
  { line_item_name: 'Tile upgrade', category: 'AFS Adjustment', total_price: 150, quantity: 2, approved_unit_price: 75, description: 'Porcelain (SKU: 1001) · per box || 12x24 grey' },
  { line_item_name: 'Removed service: Grout', service_type: 'AFS Adjustment', total_price: -150, description: 'x (SKU: N/A)' },
  { line_item_name: 'Optional extra', total_price: 999, is_optional: true },
];

describe('AFS change-order contract (buildAddOnContractHTML)', () => {
  it('splits material and service changes, removals first, credits in brackets, with SKU / description detail', () => {
    const t = text(buildAddOnContractHTML(afsQuote(), afsServices(), []));
    const mat = between(t, 'MATERIAL CHANGES / ADD-ONS', 'SERVICE LINE CHANGES');
    const svc = between(t, 'SERVICE LINE CHANGES / ADD-ONS', 'Customer Name:');
    expect(mat).toBe('MATERIAL CHANGES / ADD-ONS Quantity Description New Price Amount 1 Removed service: Grout — ($150.00) 2 Tile upgrade SKU: 1001 &middot; Desc: 12x24 grey $75.00 $150.00 ');
    // Service rows show the configurator wording (description) instead of the catalog name.
    expect(svc).toContain('1 Heated floor mat — $500.00');
    expect(svc.indexOf('Niche')).toBeLessThan(svc.indexOf('Heated floor mat'));
    expect(t).not.toContain('Optional extra');
    expect(t).toContain('Amount: $300.00 Credit Due: Sub Total: $300.00 HST: $39.00 TOTAL PAYABLE or CREDITED: (Circle above) $339.00');
    expect(t).toContain('Address: 1 Test St City: Toronto Postal Code: ON M5V 2T6');
  });

  it('colours removed rows red and added rows green', () => {
    const html = buildAddOnContractHTML(afsQuote(), afsServices(), []);
    expect(html).toMatch(/<tr style="color:#DC2626;">[\s\S]*?Removed service: Grout/);
    expect(html).toMatch(/<tr style="color:#059669;">[\s\S]*?Heated floor mat/);
    expect(html).toMatch(/<tr style="color:#1f2937;">[\s\S]*?Tile upgrade/);
  });

  it('afs_pricing_visible:false hides service prices but keeps material prices and the totals summary', () => {
    const t = text(buildAddOnContractHTML(afsQuote({ afs_pricing_visible: false }), afsServices(), []));
    expect(between(t, 'SERVICE LINE CHANGES / ADD-ONS', 'Customer Name:')).toBe('SERVICE LINE CHANGES / ADD-ONS Quantity Description 1 Removed : Niche 1 Heated floor mat ');
    expect(between(t, 'MATERIAL CHANGES', 'SERVICE LINE')).toContain('$75.00 $150.00');
    expect(t).toContain('Sub Total: $300.00 HST: $39.00 TOTAL PAYABLE or CREDITED: $339.00');
    expect(t).not.toContain('Credit Due');
  });

  it('a service-only change with hidden pricing is a 2-column table', () => {
    const html = buildAddOnContractHTML(afsQuote({ afs_pricing_visible: false }), [afsServices()[0]], []);
    expect(html).toContain('colspan="2"');
    expect(html).not.toContain('MATERIAL CHANGES');
  });

  it('a non-AFS add-on keeps the single table with the total on the first row only; BC/Alberta label tax GST', () => {
    const q = { parent_quote_id: 'p1', renovation_type: 'Bathroom', subtotal: 1000, tax_amount: 50, total: 1050, region: 'Calgary' };
    const t = text(buildAddOnContractHTML(q, [{ line_item_name: 'Extra tile', quantity: 3 }, { line_item_name: 'Extra paint' }], []));
    expect(t).toContain('Quantity Description Reason for Change Amount 3 Extra tile $1,050.00 1 Extra paint Customer Name');
    expect(t).toContain('GST: $50.00');
    expect(text(buildAddOnContractHTML({ ...q, region: 'Victoria' }, [], []))).toContain('GST: $50.00');
    expect(text(buildAddOnContractHTML({ ...q, region: 'Ontario' }, [], []))).toContain('HST: $50.00');
  });

  it('prints the signature images and dates when present, the rep name otherwise', () => {
    const html = buildAddOnContractHTML(afsQuote({ rep_signature: 'data:image/png;base64,REP', rep_signature_date: '2026-11-02' }), [], [],
      { signatureDataUrl: 'data:image/png;base64,CUST', dateSigned: '2026-11-03' });
    expect(html).toContain("<img src='data:image/png;base64,CUST'");
    expect(html).toContain("<img src='data:image/png;base64,REP'");
    expect(text(html)).toContain('Date: 2026-11-03');
    expect(text(html)).toContain('Date: 2026-11-02');
    expect(text(buildAddOnContractHTML(afsQuote(), [], []))).toContain('Installer Signature: X Test Rep Date: ___________________');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G3-8: "Removed after signing: Niche" reads "Removed: Niche" on the change order', () => {
    expect(text(buildAddOnContractHTML(afsQuote(), afsServices(), []))).toContain('Removed: Niche');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG M9: browser and server AFS change orders print the same amounts', () => {
    const s = between(text(buildAddOnContractHTML(afsQuote(), afsServices(), [])), 'MATERIAL CHANGES', 'Customer Approval');
    const b = between(text(browserAddOn(afsQuote(), afsServices(), [])), 'MATERIAL CHANGES', 'Customer Approval');
    expect(b).toBe(s);
  });

  it('pins today (M9): the browser copy drops the "$" — "75.00 150.00" vs "$75.00 $150.00"', () => {
    const b = text(browserAddOn(afsQuote(), afsServices(), []));
    expect(b).toContain('2 Tile upgrade SKU: 1001 &middot; Desc: 12x24 grey 75.00 150.00');
    expect(b).toContain('TOTAL PAYABLE or CREDITED: (Circle above) 339.00');
  });
});

describe('standard contract — merged quotes and descriptions', () => {
  const merged = { region: 'Ontario', subtotal: 3000, tax_amount: 390, total: 3390, renovation_type: 'Bathroom', notes: 'Line A\nLine B' };
  const services = [
    { line_item_name: 'Paint', service_type: 'Painting', source_renovation_type: 'Bathroom', description: '- Walls\n- Ceiling\nnot a bullet' },
    { line_item_name: 'Demo', service_type: 'Demolition', source_renovation_type: 'Bathroom', description: 'Remove vanity\nRemove tub' },
    { line_item_name: 'Cabinets', service_type: 'Cabinetry', source_renovation_type: 'Kitchen' },
    { line_item_name: 'Odd', service_type: 'Zzz', source_renovation_type: 'Kitchen' },
  ];
  const materials = [
    { material: 'Tile', sku: 'T1', quantity: 10, unit_price: 4.5, source_renovation_type: 'Bathroom' },
    { material: 'Sink', material_allowance: 300, source_renovation_type: 'Kitchen' },
  ];
  const sources = [{ quote_number: 'Q-1', renovation_type: 'Bathroom', total: 2000 }, { quote_number: 'Q-2', total: 1000 }];

  it('groups services per source renovation with a band each, trades in construction order (unknown trades last)', () => {
    const html = buildContractHTML(merged, services, materials, null, sources);
    const t = text(html);
    expect(t.indexOf('BATHROOM')).toBeLessThan(t.indexOf('KITCHEN'));
    const bath = between(t, 'BATHROOM', 'KITCHEN');
    expect(bath.indexOf('Demolition')).toBeLessThan(bath.indexOf('Painting'));
    expect(html).toContain('<li style="margin-bottom:2px; font-size:11px; color:#333;">Walls</li><li style="margin-bottom:2px; font-size:11px; color:#333;">Ceiling</li>');
    expect(html).toContain('Remove vanity<br/>Remove tub');
    expect(t).toMatch(/KITCHEN Cabinetry Cabinets Zzz Odd/);
  });

  it('merged materials get a row per renovation and the products box lists each source quote', () => {
    const t = text(buildContractHTML(merged, services, materials, null, sources));
    expect(t).toContain('Bathroom 10 T1 Tile $45.00 (Unit Price) Kitchen 1 Sink $300.00 (Allowance)');
    expect(t).toContain('Bathroom (Q-1): $2,000.00');
    expect(t).toContain('Q-2 (Q-2): $1,000.00');
    expect(t).toContain('Notes: Line A Line B');
  });

  it('a single quote with two renovation sections prints a band per section', () => {
    const t = text(buildContractHTML({ region: 'Ontario', total: 100 }, [
      { line_item_name: 'Demo', service_type: 'Demolition', section_id: 's1', section_name: 'Main Bath' },
      { line_item_name: 'Paint', service_type: 'Painting', section_id: 's2', section_name: 'Ensuite' },
    ], [
      { material: 'Tile', unit_price: 2, section_id: 's1', section_name: 'Main Bath' },
      { material: 'Grout', unit_price: 1, section_id: 's2', section_name: 'Ensuite' },
    ]));
    expect(t).toMatch(/Main Bath DEMOLITION|Main Bath Demolition/i);
    expect(t.indexOf('Main Bath')).toBeLessThan(t.indexOf('Ensuite'));
    expect(t).toMatch(/Main Bath 1 Tile \$2\.00 \(Unit Price\) Ensuite 1 Grout \$1\.00 \(Unit Price\)/);
  });
});

describe('Alberta and BC contracts — bullets and sections', () => {
  const svc = [
    { line_item_name: 'Demo', service_type: 'Demolition', description: '• Remove tub\n• Remove tile', total_price: 1000, section_id: 'a', section_name: 'Main Bath' },
    { line_item_name: 'Paint', service_type: 'Painting', description: 'Two coats\nTrim', total_price: 500, section_id: 'b', section_name: 'Hall Bath' },
  ];
  const mat = [
    { material: 'Tile', sku: 'T1', quantity: 2, unit_price: 10, description: 'Grey', section_id: 'a', section_name: 'Main Bath' },
    { material: 'Paint', material_allowance: 80, section_id: 'b', section_name: 'Hall Bath' },
  ];

  it('Alberta: bullet lists, section bands, and material amount = unit price × qty else allowance × qty', () => {
    const html = buildAlbertaContractHTML({ region: 'Calgary', subtotal: 1600, tax_amount: 80, total: 1680 }, svc, mat);
    expect(html).toContain('<li style="margin-bottom:2px;font-size:10px;">Remove tub</li><li style="margin-bottom:2px;font-size:10px;">Remove tile</li>');
    expect(html).toContain('Two coats<br/>Trim');
    const t = text(html);
    expect(t.indexOf('Main Bath')).toBeLessThan(t.indexOf('Hall Bath'));
    expect(t).toMatch(/Main Bath 2 T1 Tile Grey \$20\.00 Hall Bath 1 Paint \$80\.00/);
  });

  it('BC: scope rows by section with their own price, materials by section', () => {
    const html = buildBCContractHTML({ region: 'Kelowna', subtotal: 1600, tax_amount: 192, total: 1792 }, svc, mat);
    const t = text(html);
    expect(html).toContain('<li style="margin-bottom:2px;font-size:10px;">Remove tub</li>');
    expect(t).toMatch(/Main Bath Remove tub Remove tile \$1,000\.00 Hall Bath Two coats Trim \$500\.00/);
    expect(t).toMatch(/Main Bath T1 Tile Grey \$20\.00 Hall Bath Paint \$80\.00/);
  });

  it('isBC accepts every BC spelling (case / spaces) and nothing else', () => {
    for (const r of ['British Columbia', ' bc ', 'Vancouver - Mainland', 'vancouver mainland', 'Victoria', 'KELOWNA']) expect(isBC(r)).toBe(true);
    for (const r of ['', null, 'Ontario', 'Vancouver Island', 'Calgary']) expect(isBC(r)).toBe(false);
    expect(CONSTRUCTION_ORDER[0]).toBe('Demolition (3PC)');
  });
});

describe('private contract', () => {
  const svc = [{ line_item_name: 'Demo', description: '- Remove tub\n- Remove tile', total_price: 6000 }];
  const mat = [{ material: 'Tile', sku: 'T1', quantity: 10, description: 'Grey' }];
  const addr = (customer_address, region = '') => text(buildPrivateContractHTML({ customer_address, region, total: 10000, subtotal: 8849.56, tax_amount: 1150.44, quote_date: '2026-11-02T12:00:00Z' }, svc, mat));
  const field = (t, label, next) => between(t, `${label}:`, `${next}:`).replace(`${label}:`, '').trim();

  it('splits a 4-part address into street / city / province / postal', () => {
    const t = addr('1 Test St, Unit 2, Toronto, ON M5V 2T6');
    expect(field(t, 'City', 'Province')).toBe('Unit 2');
    expect(field(t, 'Province', 'Postal')).toBe('ON');
    expect(field(t, 'Postal', 'Home Phone')).toBe('M5V 2T6');
  });

  it('3-part and 2-part addresses, with and without a postal code; the quote region wins as province', () => {
    let t = addr('1 Test St, Toronto, ON M5V2T6');
    expect([field(t, 'City', 'Province'), field(t, 'Province', 'Postal'), field(t, 'Postal', 'Home Phone')]).toEqual(['Toronto', 'ON', 'M5V2T6']);
    t = addr('1 Test St, Toronto, Ontario');
    expect([field(t, 'Province', 'Postal'), field(t, 'Postal', 'Home Phone')]).toEqual(['Ontario', '']);
    t = addr('1 Test St, ON M5V 2T6');
    expect([field(t, 'City', 'Province'), field(t, 'Province', 'Postal'), field(t, 'Postal', 'Home Phone')]).toEqual(['', 'ON', 'M5V 2T6']);
    t = addr('1 Test St, Toronto, ON M5V 2T6', 'Ontario');
    expect(field(t, 'Province', 'Postal')).toBe('Ontario');
    // CURRENT BEHAVIOUR: a lower-case postal code is not recognised.
    t = addr('1 Test St, Toronto, on m5v 2t6');
    expect([field(t, 'Province', 'Postal'), field(t, 'Postal', 'Home Phone')]).toEqual(['on m5v 2t6', '']);
  });

  it('description of work lists services with their bullet lines, then materials; empty -> "To be confirmed."', () => {
    const html = buildPrivateContractHTML({ total: 0 }, svc, mat);
    expect(html).toContain('• Demo: Remove tub; Remove tile\n• 10x Tile (T1) — Grey');
    expect(buildPrivateContractHTML({}, [], [])).toContain('To be confirmed.');
    const sectioned = buildPrivateContractHTML({}, [
      { line_item_name: 'Demo', section_id: 'a', section_name: 'Main' },
      { line_item_name: 'Paint', section_id: 'b' },
    ], [{ material: 'Tile', section_id: 'a' }]);
    // CURRENT BEHAVIOUR: a line with no description repeats its name ("Demo: Demo").
    expect(sectioned).toContain('[Main]\n• Demo: Demo\n• 1x Tile\n\n[Renovation 2]\n• Paint: Paint');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G3-9: the private contract payment boxes add up to the contract total', () => {
    const html = buildPrivateContractHTML({ total: 10000, subtotal: 8849.56, tax_amount: 1150.44 }, svc, mat);
    const box = (label) => Number(html.match(new RegExp(`${label}</span><span class="tv">\\$([\\d,.]+)`))[1].replace(/,/g, ''));
    const sum = box('Deposit Upon Signing') + box('Due Upon Start') + box('Due Mid-Project') + box('Due on Completion');
    expect(sum).toBe(10000);
  });

  it('pins today: $4,000 + $4,000 + $4,000 + $2,000 = $14,000 printed against a $10,000 total', () => {
    const t = text(buildPrivateContractHTML({ total: 10000, subtotal: 8849.56, tax_amount: 1150.44 }, svc, mat));
    expect(t).toContain('Deposit Upon Signing $4,000.00 Due Upon Start $4,000.00');
    expect(t).toContain('Due Mid-Project $4,000.00 Due on Completion $2,000.00 Total $10,000.00');
  });
});

describe('buildContractHTMLForQuote routing precedence', () => {
  const title = (q) => (buildContractHTMLForQuote(q, [], []).match(/<title>([^<]*)<\/title>/) || [])[1];
  it('private > add-on > Quebec > BC > Alberta > standard', () => {
    expect(title({ is_private: true, parent_quote_id: 'p', region: 'Quebec' })).toBe(title({ is_private: true }));
    expect(title({ parent_quote_id: 'p', region: 'Quebec' })).toBe('Authorization for Change of Installation');
    const std = title({ region: 'Ontario' });
    for (const region of ['Quebec', 'Victoria', 'Edmonton']) expect(title({ region })).not.toBe(std);
    expect(title({ region: 'Victoria' })).not.toBe(title({ region: 'Edmonton' }));
    expect(title({ region: 'GTA' })).toBe(std);
  });
});
