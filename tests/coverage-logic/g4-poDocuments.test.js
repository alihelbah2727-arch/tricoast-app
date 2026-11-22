/**
 * Modules covered: src/lib/poBrands.js, src/lib/poHtmlUtils.js,
 * src/lib/buildPOHtml.js, src/lib/combinedPOHtml.js,
 * src/lib/buildSubcontractorStatementHtml.js, src/lib/subcontractorPayables.js.
 * Findings: M33 (vendor PO totals use unit price x quantity; allowance-only
 * lines print $0.00), M34 (blank quantity -> PO line prints quantity 1),
 * D6 (PO date one day early), NEW-G4-3 (PO documents insert names unescaped).
 *
 * Plain English: these build the purchase orders emailed to vendors and the
 * subcontractor payment statement. The PO line total is unit price x quantity;
 * a line that only carries a material allowance prints $0.00 (M33). A blank
 * quantity silently becomes 1 on the emailed PO (M34 symptom at the document
 * level). The finished-materials PO date from a plain "YYYY-MM-DD" prints the
 * previous day in Toronto (D6). The subcontractor statement escapes its text;
 * the PO documents do not, so a material called "<b>" is injected as markup.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PO_BRANDS, getPOBrand, getPOBrandHeaderHtml } from '@/lib/poBrands';
import { generateFinishedPOHtml } from '@/lib/poHtmlUtils';
import { buildPOHtml, resolvePOVendor } from '@/lib/buildPOHtml';
import { getRoughQty, combinedPOTotal, generateCombinedPOHtml } from '@/lib/combinedPOHtml';
import { buildSubcontractorStatementHtml } from '@/lib/buildSubcontractorStatementHtml';
import { safeFormatDate, STATUS_COLORS, TRADE_COLORS } from '@/lib/subcontractorPayables';

const ORIGINAL_TZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Toronto'; });
afterAll(() => { process.env.TZ = ORIGINAL_TZ; });

const quote = { quote_number: 'Q-2026-001', customer_name: 'Test Customer', customer_address: '1 Test St, Testville' };
const tile = { material: 'Porcelain tile', sku: '1001-234', description: '12x24 grey', quantity: 40, qty_unit: 'Box', unit_price: 3.5, material_allowance: 4 };
const allowanceOnly = { material: 'Vanity allowance', quantity: 1, material_allowance: 600 };

describe('poBrands', () => {
  it('unknown brand falls back to TriCoast', () => {
    expect(getPOBrand('Nope')).toBe(PO_BRANDS.TriCoast);
    expect(getPOBrand('Cerastone').label).toBe('Cera Stone');
  });

  it('header shows logo, address, PO type and delivery vs pickup colours', () => {
    const d = getPOBrandHeaderHtml('Cerastone', { poTypeLabel: 'Rough Materials PO', deliveryType: 'Delivery' });
    expect(d).toContain('alt="Cera Stone"');
    expect(d).toContain('Rough Materials PO');
    expect(d).toContain('🚚 Delivery');
    expect(d).toContain('color:#8A6D3B'); // accent
    const p = getPOBrandHeaderHtml('Cerastone', { deliveryType: 'Pickup' });
    expect(p).toContain('📦 Pickup');
    expect(p).toContain('color:#2A2A2A'); // dark
    expect(p).not.toContain('margin-top:4px">Rough');
    expect(getPOBrandHeaderHtml()).toContain('🚚 Delivery');
  });
});

describe('poHtmlUtils.generateFinishedPOHtml', () => {
  it('40 boxes at $3.50 -> line and PO total $140.00 (unit price, not allowance: M33 PO side)', () => {
    const html = generateFinishedPOHtml(quote, [tile]);
    expect(html).toContain('40<span');
    expect(html).toContain('Box</span>');
    expect(html).toContain('$140.00');
    expect(html).not.toContain('$160.00');
    expect(html).toContain('PO Store: #____________');
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: should an allowance-only line price on the vendor PO? (M33)', () => {
    it('an allowance-only $600 vanity prints $0.00 and adds nothing to the total', () => {
      const html = generateFinishedPOHtml(quote, [tile, allowanceOnly]);
      expect(html).toMatch(/Vanity allowance<\/td>[\s\S]*?\$0\.00/);
      expect(html).toContain('<td style="text-align:right">$140.00</td>');
    });
  });

  it('M34 at document level: a blank quantity prints as 1 and is priced as 1', () => {
    const html = generateFinishedPOHtml(quote, [{ ...tile, quantity: undefined }]);
    expect(html).toContain('1<span');
    expect(html).toContain('$3.50');
  });

  it('store, lead number, creator, vendor and brand colours', () => {
    const html = generateFinishedPOHtml(
      quote, [tile], { store_number: '7001', store_name: 'Test Store', district: 'D1' }, 'Pickup', 'L-99', 'Buyer One',
      { name: 'Vendor Co', address: '2 Vendor Rd', contact_person: 'Pat', phone: '555-0100' }, 'Cerastone',
    );
    expect(html).toContain('PO Store: #7001 — Test Store (D1)');
    expect(html).toContain('Lead #: L-99');
    expect(html).toContain('Created by: Buyer One');
    expect(html).toContain('Vendor: Vendor Co');
    expect(html).toContain('Attn: Pat');
    expect(html).toContain('555-0100');
    expect(html).toContain('background: #2A2A2A');
    expect(html).toContain('📦 Pickup');
    const bare = generateFinishedPOHtml({}, [], { store_number: '1', store_name: 'S' }, 'Delivery', null, null, {});
    expect(bare).toContain('PO Store: #1 — S</div>');
    expect(bare).toContain('$0.00');
    expect(bare).not.toContain('Vendor:');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G4-3: material names are HTML-escaped on the vendor PO', () => {
    const html = generateFinishedPOHtml(quote, [{ ...tile, material: '<img src=x onerror=alert(1)>' }]);
    expect(html).not.toContain('<img src=x');
  });
});

describe('buildPOHtml', () => {
  it('prints SKU, store, unit price, allowance and unit-price total; header total sums unit x qty', () => {
    const html = buildPOHtml({ ...quote, store_number: '7002' }, [tile, { ...allowanceOnly, store: 'HD 7002' }]);
    expect(html).toContain('1001-234');
    expect(html).toContain('$3.50');
    expect(html).toContain('$4.00'); // allowance column
    expect(html).toContain('$600.00'); // allowance column of the vanity
    expect(html).toContain('HD 7002');
    expect(html).toMatch(/Total<\/td><td[^>]*>\$140\.00<\/td><\/tr><\/tfoot>/);
    expect(html).toContain('Store #: 7002');
    expect(html).toContain('Finished Materials PO');
  });

  it('order_date wins over quote_date; dates with a time print that local day', () => {
    const html = buildPOHtml({ ...quote, order_date: '2026-03-15T12:00:00', quote_date: '2026-01-01T12:00:00' }, []);
    expect(html).toContain('Mar 15, 2026');
    expect(buildPOHtml({ quote_date: '2026-01-02T12:00:00', order_number: 'PO-9' }, [])).toContain('Jan 2, 2026');
    expect(buildPOHtml({ order_number: 'PO-9' }, [])).toContain('PO-9');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D6: an order_date of "2026-03-15" prints Mar 15, 2026 (not Mar 14) in Toronto', () => {
    expect(buildPOHtml({ ...quote, order_date: '2026-03-15' }, [])).toContain('Mar 15, 2026');
  });

  it('pins today: "2026-03-15" prints Mar 14, 2026 in Toronto', () => {
    expect(buildPOHtml({ ...quote, order_date: '2026-03-15' }, [])).toContain('Mar 14, 2026');
  });

  it('vendor block replaces the store line; store info line otherwise', () => {
    const v = buildPOHtml(quote, [], { store_number: '1', store_name: 'S' }, { name: 'V', address: 'A', contact_person: 'C', phone: 'P', email: 'v@example.test' });
    expect(v).toContain('<strong>Vendor:</strong> V');
    expect(v).toContain('Tel: P');
    expect(v).toContain('v@example.test');
    expect(v).not.toContain('Store #: 1');
    const s = buildPOHtml(quote, [], { store_number: '1', store_name: 'S', district: 'East' });
    expect(s).toContain('Store #: 1 — S (East)');
    expect(buildPOHtml(quote, [], null, { name: 'Only' })).not.toContain('Tel:');
  });

  it('resolvePOVendor: dialog choice > PO vendor > first line with a vendor', () => {
    const map = { 'Vendor A': { name: 'Vendor A', email: 'a@example.test' }, v2: { name: 'Vendor Two' } };
    expect(resolvePOVendor({ vendor_name: 'X' }, [], { name: 'Picked' }, map)).toEqual({ name: 'Picked' });
    expect(resolvePOVendor({ vendor_name: 'Vendor A' }, [], null, map)).toBe(map['Vendor A']);
    expect(resolvePOVendor({ vendor_name: 'New', vendor_email: 'n@example.test' }, [], null, map))
      .toEqual({ name: 'New', email: 'n@example.test', phone: null, address: null });
    expect(resolvePOVendor({ vendor_name: 'New' }, [], null)).toMatchObject({ email: null });
    expect(resolvePOVendor({}, [{}, { vendor_id: 'v2' }], null, map)).toEqual({ name: 'Vendor Two' });
    expect(resolvePOVendor({}, [{ vendor_name: 'Vendor A' }], null, map)).toBe(map['Vendor A']);
    expect(resolvePOVendor({}, [{ vendor_name: 'Loose' }], null, map)).toEqual({ name: 'Loose', phone: null, email: null });
    expect(resolvePOVendor({}, [{ vendor_id: 'gone' }], null, map)).toBe(null);
    expect(resolvePOVendor(null, null, null)).toBe(null);
  });
});

describe('combinedPOHtml', () => {
  const rough = [
    { description: '2x4 stud', sku: 'R1', store_qty: 10, shop_qty: '2', unit: 'ea', unit_price: 4.25, colour: 'Natural', notes: 'kiln dried' },
    { description: 'Screws', store_qty: 'x', unit_price: 0 },
  ];

  it('rough quantity = store + shop (junk counts as 0)', () => {
    expect(getRoughQty(rough[0])).toBe(12);
    expect(getRoughQty(rough[1])).toBe(0);
  });

  it('combined total: finished $140.00 + rough 12 x $4.25 = $191.00', () => {
    expect(combinedPOTotal([tile], rough)).toBe(191);
    expect(combinedPOTotal([], [])).toBe(0);
  });

  it('document has both sections with counts, subtotals and the grand total', () => {
    const html = generateCombinedPOHtml({
      quote, finishedItems: [tile], roughItems: rough,
      storeInfo: { store_number: '7001', store_name: 'Test Store' }, deliveryType: 'Pickup', leadNumber: 'L-1', creatorName: 'Buyer',
      vendorInfo: { name: 'Vendor Co', address: 'Addr', contact_person: 'Pat', phone: '555' },
    });
    expect(html).toContain('Finished Materials (1)');
    expect(html).toContain('Rough Materials (2)');
    expect(html).toContain('Finished Subtotal</td><td style="background:#1B2A4A;color:white;padding:8px 12px;font-size:11px;text-align:right;font-weight:700">$140.00');
    expect(html).toContain('$51.00'); // rough line + subtotal
    expect(html).toContain('$191.00');
    expect(html).toContain('Natural · kiln dried');
    expect(html).toContain('PO Store: #7001 — Test Store');
    expect(html).toContain('Vendor: Vendor Co');
    expect(html).toContain('Lead #: L-1');
    // A rough line with no price shows a dash, not $0.00
    expect(html).toMatch(/Screws<\/td>[\s\S]*?>—<\/td>\s*<td[^>]*>—<\/td>/);
  });

  it('empty sections are omitted; no store prints the blank store line', () => {
    const html = generateCombinedPOHtml({ quote: {}, finishedItems: [], roughItems: [] });
    expect(html).not.toContain('Finished Materials (');
    expect(html).not.toContain('Rough Materials (');
    expect(html).toContain('#____________');
    expect(html).toContain('$0.00');
    const withDistrict = generateCombinedPOHtml({ quote, finishedItems: [{ material: 'X' }], roughItems: [], storeInfo: { store_number: 2, store_name: 'B', district: 'West' }, vendorInfo: { name: 'V' } });
    expect(withDistrict).toContain('(West)');
    expect(withDistrict).toContain('Each</span>');
  });
});

describe('buildSubcontractorStatementHtml', () => {
  const payable = { name: 'Test Plumbing <Ltd>', trade: 'Plumbing', email: 'sub@example.test' };
  const totals = { contract: 2000, paid: 1500, extras: 250, balance: 750 };

  it('lists the jobs with per-job balance (balance field wins over amount) and escapes text', () => {
    const html = buildSubcontractorStatementHtml({
      payable, totals, preparedBy: 'Finance & Co', note: 'Line 1\n<script>', generatedAt: 'Mar 1, 2026',
      jobs: [
        { quoteNumber: 'Q-1', customerName: 'A', trade: 'Plumbing', quoteDate: '2026-03-15', jobTotal: 1200, paid: 900, recordedExtras: 250, balance: 550 },
        { quoteNumber: 'Q-2', jobTotal: 800, paid: 600, amount: 200 },
      ],
    });
    expect(html).toContain('Test Plumbing &lt;Ltd&gt;');
    expect(html).toContain('Finance &amp; Co');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('Jobs included (2)');
    expect(html).toContain('Mar 15, 2026'); // date-only string is read at local noon (no D6 shift)
    expect(html).toContain('550.00');
    expect(html).toContain('200.00');
    expect(html).toContain('1,200.00');
    expect(html).toContain('Notes');
    expect(html).toContain(' · Plumbing');
    // Q-2 has no extras -> dash; no customer -> dash
    expect(html).toMatch(/Q-2<\/td>\s*<td[^>]*>—<\/td>/);
  });

  it('empty statement: placeholder row, defaults for name/trade/email/preparedBy, no notes block', () => {
    const html = buildSubcontractorStatementHtml({ payable: {}, jobs: [], totals: { contract: 0, paid: 0, extras: 0, balance: 0 }, generatedAt: 'x' });
    expect(html).toContain('No jobs included.');
    expect(html).toContain('>Subcontractor<');
    expect(html).toContain('Multiple');
    expect(html).not.toContain('>Notes<');
    expect(html).toContain('0.00');
  });
});

describe('subcontractorPayables.safeFormatDate', () => {
  it('date-only strings keep their calendar day; ISO and Date inputs format; junk is echoed', () => {
    expect(safeFormatDate('2026-03-15')).toBe('Mar 15, 2026');
    expect(safeFormatDate('2026-03-15T15:00:00')).toBe('Mar 15, 2026');
    expect(safeFormatDate(new Date(2026, 0, 2))).toBe('Jan 2, 2026');
    expect(safeFormatDate('not a date')).toBe('not a date');
    expect(safeFormatDate('')).toBe('—');
    expect(safeFormatDate(null)).toBe('—');
  });

  it('colour tables cover the payable statuses and trades', () => {
    expect(Object.keys(STATUS_COLORS)).toEqual(['Paid', 'Pending']);
    expect(TRADE_COLORS.Plumbing).toContain('blue');
  });
});
