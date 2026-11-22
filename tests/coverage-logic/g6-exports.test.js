// @vitest-environment jsdom
/**
 * Coverage (G6): src/lib/exportExcel.js, exportLeadsExcel.js, exportSubcontractors.js,
 * exportLeadsPdf.js, exportNotificationMatrix.js, exportBillableReportPdf.js,
 * exportDomToPdf.js, heicToPdf.js.
 *
 * Findings: D6 confirmed in the leads exports (date-only `date_lead_captured`
 * parsed as UTC midnight prints the previous day in Ontario). NEW-G6-2:
 * the billable-commission PDF passes HSL numbers to jsPDF's RGB colour setter.
 *
 * Plain English: the spreadsheet and PDF exports are checked cell by cell — the
 * column headings, the order, what an empty value turns into, money written as
 * $1,234.56, how long text is cut, and when a new page starts. xlsx is the real
 * library (only the file download is intercepted); jsPDF is replaced by a
 * recorder so every piece of text written onto the page can be read back.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';

const ORIGINAL_TZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Toronto'; });
afterAll(() => { process.env.TZ = ORIGINAL_TZ; });

// ---- xlsx: real library, download intercepted --------------------------------
const xlsxWrites = vi.hoisted(() => []);
vi.mock('xlsx', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, writeFile: (wb, name) => xlsxWrites.push({ wb, name }) };
});
import * as XLSX from 'xlsx';

// ---- jsPDF recorder -----------------------------------------------------------
const pdfs = vi.hoisted(() => []);
vi.mock('jspdf', () => {
  const SIZES = { a4: [595.28, 841.89], letter: [612, 792] };
  class FakePDF {
    constructor(opts = {}) {
      this.opts = opts;
      let [w, h] = Array.isArray(opts.format) ? opts.format : SIZES[opts.format || 'a4'];
      if (opts.orientation === 'landscape' && h > w) [w, h] = [h, w];
      this.w = w; this.h = h;
      this.pages = 1; this.page = 1;
      this.texts = []; this.images = []; this.colors = [];
      this.internal = {
        pageSize: { getWidth: () => this.w, getHeight: () => this.h },
        getNumberOfPages: () => this.pages,
      };
      pdfs.push(this);
      return new Proxy(this, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : () => {}) });
    }
    text(t, x, y, o) { this.texts.push({ t: Array.isArray(t) ? t.join(' ') : String(t), x, y, page: this.page, o }); }
    addPage() { this.pages += 1; this.page = this.pages; }
    setPage(p) { this.page = p; }
    getTextWidth(s) { return String(s).length * 4; }
    splitTextToSize(s) { return [s]; }
    addImage(...a) { this.images.push({ page: this.page, args: a }); }
    setTextColor(...c) { this.colors.push(['text', ...c]); }
    setFillColor(...c) { this.colors.push(['fill', ...c]); }
    output(kind) { return kind === 'blob' ? new Blob(['%PDF-fake'], { type: 'application/pdf' }) : ''; }
    save(name) { this.saved = name; }
  }
  return { jsPDF: FakePDF, default: FakePDF };
});

vi.mock('html2canvas', () => ({
  default: vi.fn(async () => ({ width: 1000, height: 3000, toDataURL: () => 'data:image/png;base64,AAA' })),
}));
vi.mock('heic2any', () => ({ default: vi.fn(async () => [new Blob(['jpeg'], { type: 'image/jpeg' })]) }));

import html2canvas from 'html2canvas';
import heic2any from 'heic2any';
import { exportToExcel } from '@/lib/exportExcel';
import { exportLeadsToExcel } from '@/lib/exportLeadsExcel';
import { exportSubcontractorsWithInstallers } from '@/lib/exportSubcontractors';
import { exportLeadsToPdf } from '@/lib/exportLeadsPdf';
import { exportNotificationMatrixPdf } from '@/lib/exportNotificationMatrix';
import { exportBillableReportPdf } from '@/lib/exportBillableReportPdf';
import { buildPdfFromElement, exportDomToPdf } from '@/lib/exportDomToPdf';
import { isHeicFile, heicFileToPdf } from '@/lib/heicToPdf';

const sheetRows = (wb, name) => XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' });
const lastPdf = () => pdfs[pdfs.length - 1];
const textsOf = (pdf, page) => pdf.texts.filter((t) => page == null || t.page === page).map((t) => t.t);

beforeEach(() => {
  xlsxWrites.length = 0;
  pdfs.length = 0;
});

describe('exportExcel.exportToExcel', () => {
  it('array rows + headers: header row first, auto column widths capped at 50, .xlsx added', () => {
    exportToExcel('report', [{ name: 'Quotes', headers: ['Quote #', 'Total'], rows: [['Q-1001', 1234.5], ['Q-1002', null]] }]);
    const { wb, name } = xlsxWrites[0];
    expect(name).toBe('report.xlsx');
    expect(sheetRows(wb, 'Quotes')).toEqual([['Quote #', 'Total'], ['Q-1001', 1234.5], ['Q-1002', '']]);
    expect(wb.Sheets.Quotes['!cols']).toEqual([{ wch: 9 }, { wch: 8 }]);
    exportToExcel('x.xlsx', { name: 'W', headers: ['A'], rows: [['y'.repeat(80)]] });
    expect(xlsxWrites[1].name).toBe('x.xlsx');
    expect(xlsxWrites[1].wb.Sheets.W['!cols']).toEqual([{ wch: 50 }]);
  });
  it('object rows + headers: projected in header order, missing keys blank, zero kept', () => {
    exportToExcel('r', [{ name: 'S', headers: ['b', 'a'], rows: [{ a: 1, b: 0, c: 'dropped' }, { a: 'x' }, null] }]);
    expect(sheetRows(xlsxWrites[0].wb, 'S')).toEqual([['b', 'a'], [0, 1], ['', 'x'], ['', '']]);
    expect(xlsxWrites[0].wb.Sheets.S['!cols']).toBeUndefined();
  });
  it('no headers: rows written as-is; sheet names default and are cut to 31 chars', () => {
    exportToExcel('r', [{ rows: [{ k: 1 }] }, { name: 'A very long sheet name that exceeds the limit', rows: [] }]);
    const wb = xlsxWrites[0].wb;
    expect(wb.SheetNames).toEqual(['Sheet1', 'A very long sheet name that exc']);
    expect(sheetRows(wb, 'Sheet1')).toEqual([['k'], [1]]);
  });
});

describe('exportLeadsExcel.exportLeadsToExcel', () => {
  const lead = {
    lead_number: 'L-1', booking_id: 'B-9', customer_name: 'Test Customer', email: 'c@x.test', phone: '555-0100',
    status: 'New', renovation_type: 'Full Kitchen Renovation', region: 'Ontario', store_number: '7001',
    store_name: 'Store A', assigned_to_name: 'Rep One', date_lead_captured: '2026-03-05T15:00:00Z',
    closing_reason_category: '', closing_reason_notes: undefined,
  };
  it('writes 14 columns per lead plus a Report Info sheet with the count and filter', () => {
    exportLeadsToExcel([lead, { lead_number: 'L-2', date_lead_captured: 'not-a-date' }], { filterLabel: 'Ontario only' });
    const { wb, name } = xlsxWrites[0];
    expect(name).toMatch(/^leads-report-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const rows = sheetRows(wb, 'Leads');
    expect(rows[0]).toHaveLength(14);
    expect(rows[0][0]).toBe('Lead #');
    expect(rows[1]).toEqual(['L-1', 'B-9', 'Test Customer', 'c@x.test', '555-0100', 'New', 'Full Kitchen Renovation',
      'Ontario', '7001', 'Store A', 'Rep One', 'Mar 5, 2026', '', '']);
    expect(rows[2][11]).toBe('not-a-date'); // unparseable date is passed through verbatim
    expect(sheetRows(wb, 'Report Info')[1][1]).toBe('2 leads · Ontario only');
  });
  it('no leads and no filter: header only, "0 leads"', () => {
    exportLeadsToExcel();
    expect(sheetRows(xlsxWrites[0].wb, 'Leads')).toHaveLength(1);
    expect(sheetRows(xlsxWrites[0].wb, 'Report Info')[1][1]).toBe('0 leads');
  });
  // D6: date_lead_captured is a date-only field (base44/entities/Lead.jsonc:211-213).
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D6: a lead captured on 2026-03-05 exports as Mar 5, 2026 (prints Mar 4 in Ontario)', () => {
    exportLeadsToExcel([{ lead_number: 'L-3', date_lead_captured: '2026-03-05' }]);
    expect(sheetRows(xlsxWrites[0].wb, 'Leads')[1][11]).toBe('Mar 5, 2026');
  });
});

describe('exportSubcontractors.exportSubcontractorsWithInstallers', () => {
  it('one row per installer, archived subs skipped, legacy single-installer fields and HD badges flattened', () => {
    exportSubcontractorsWithInstallers([
      { name: 'Acme Tile', trade: 'Tile', region: 'Ontario', is_active: true, compliance_status: 'Compliant', email: 'a@x.test',
        liability_insurance_expiry: '2027-01-31', wsib_expiry: '2026-12-31',
        installers: [
          { name: 'Inst A', trade: 'Tile', home_depot_badges: [{ expiry_date: '2027-02-01' }, {}, { expiry_date: '2027-06-01' }] },
          { name: 'Inst B', home_depot_badge_expiry: '2026-09-09', license_expiry: '2028-01-01', notes: 'nights' },
        ] },
      { name: 'Old Co', archived: true, installers: [{ name: 'Ghost' }] },
      { name: 'Solo Plumb', is_active: false, installer_name: 'Pat', installer_trade: 'Plumbing', installer_phone: '555-0101' },
      { name: 'Empty Elec' },
    ]);
    const { wb, name } = xlsxWrites[0];
    expect(name).toMatch(/^subcontractors-installers-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const rows = XLSX.utils.sheet_to_json(wb.Sheets['Subs & Installers'], { defval: '' });
    expect(rows.map((r) => [r.Subcontractor, r['Installer Name'], r.Status])).toEqual([
      ['Acme Tile', 'Inst A', 'Active'], ['Acme Tile', 'Inst B', 'Active'],
      ['Solo Plumb', 'Pat', 'Inactive'], ['Empty Elec', '', 'Active'],
    ]);
    expect(rows[0]['Installer HD Badge Expiry']).toBe('2027-02-01; 2027-06-01');
    expect(rows[1]).toMatchObject({ 'Installer HD Badge Expiry': '2026-09-09', 'Installer License Expiry': '2028-01-01', 'Installer Notes': 'nights' });
    expect(rows[0]).toMatchObject({ 'WSIB Expiry': '2026-12-31', 'Liability Insurance Expiry': '2027-01-31', Compliance: 'Compliant' });
    expect(rows[2]).toMatchObject({ 'Installer Trade': 'Plumbing', 'Installer Phone': '555-0101' });
    expect(Object.keys(rows[0])).toHaveLength(17);
  });
});

describe('exportLeadsPdf.exportLeadsToPdf', () => {
  const mk = (i) => ({ lead_number: `L-${i}`, customer_name: `Customer ${i}`, status: 'New', date_lead_captured: '2026-03-05T15:00:00Z' });
  it('landscape A4 title, count + filter line, 10 headers, one text per cell', async () => {
    await exportLeadsToPdf([mk(1)], { filterLabel: 'Status: New' });
    const pdf = lastPdf();
    expect(pdf.opts).toMatchObject({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const t = textsOf(pdf);
    expect(t[0]).toBe('Leads Report');
    expect(t[1]).toMatch(/^Generated .+ {2}· {2}1 leads {2}· {2}Status: New$/);
    expect(t.slice(2, 12)).toEqual(['Lead #', 'Booking ID', 'Customer', 'Email', 'Phone', 'Status', 'Renovation', 'Region', 'Rep', 'Captured']);
    expect(t.slice(12)).toEqual(['L-1', '', 'Customer 1', '', '', 'New', '', '', '', 'Mar 5, 2026']);
    expect(pdf.saved).toMatch(/^leads-report-\d{4}-\d{2}-\d{2}\.pdf$/);
  });
  it('cuts long cells to the column width with an ellipsis', async () => {
    await exportLeadsToPdf([{ customer_name: 'A'.repeat(40), email: 'e'.repeat(60) + '@x.test' }]);
    const t = textsOf(lastPdf());
    expect(t).toContain('A'.repeat(28) + '…'); // Customer column 105pt -> 29 chars max
    expect(t).toContain('e'.repeat(35) + '…'); // Email column 130pt -> 36 chars max
  });
  it('30 rows fit on page 1; row 31 starts page 2 with the header repeated', async () => {
    await exportLeadsToPdf(Array.from({ length: 31 }, (_, i) => mk(i + 1)));
    const pdf = lastPdf();
    expect(pdf.pages).toBe(2);
    expect(textsOf(pdf, 1)).toContain('L-30');
    expect(textsOf(pdf, 2)).toEqual(['Lead #', 'Booking ID', 'Customer', 'Email', 'Phone', 'Status', 'Renovation', 'Region', 'Rep', 'Captured',
      'L-31', '', 'Customer 31', '', '', 'New', '', '', '', 'Mar 5, 2026']);
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D6: date-only capture date 2026-03-05 prints as Mar 5, 2026 (prints Mar 4 in Ontario)', async () => {
    await exportLeadsToPdf([{ date_lead_captured: '2026-03-05' }]);
    expect(textsOf(lastPdf())).toContain('Mar 5, 2026');
  });
});

describe('exportNotificationMatrix.exportNotificationMatrixPdf', () => {
  const roles = [{ value: 'admin', label: 'Administrator' }, { value: 'finance', label: 'Finance' }, { value: 'qa', label: 'QA Lead' }];
  const categories = [{ name: 'Sales' }, { name: 'Empty' }, { name: 'Finance' }];
  const rules = [
    { label: 'Quote sold', _category: 'Sales', enabled: true, channels: ['email', 'in_app'], enabled_roles: ['admin', 'finance'] },
    { label: 'Deposit verified — a very long notification label that is cut', _category: 'Finance', enabled: true, channels: ['email'], enabled_roles: ['finance'] },
    { label: 'Legacy rule', _category: 'Finance', enabled: false, channels: ['in_app'], enabled_roles: ['admin'] },
    { label: 'Orphan', _category: 'Nope', enabled: true, channels: [], enabled_roles: ['admin'] },
  ];
  it('headline counts include every rule; orphan categories are dropped from the table', async () => {
    await exportNotificationMatrixPdf(rules, roles, categories);
    const pdf = lastPdf();
    const t = textsOf(pdf);
    expect(pdf.opts).toMatchObject({ orientation: 'landscape', format: 'letter' });
    expect(t).toContain('Notification Rules — Role Matrix');
    expect(t).toContain('3 active');
    expect(t).toContain('4 total');
    expect(t).toContain('SALES');
    expect(t).toContain('FINANCE');
    expect(t).not.toContain('EMPTY');
    expect(t).not.toContain('Orphan'); // CURRENT BEHAVIOUR: a rule whose category is not listed silently disappears
    expect(t).toContain('Deposit verified — a very long notification …'); // cut to 44 chars + …
    expect(t).toContain('Email + In-App');
    expect(t).toContain('In-App');
    expect(pdf.saved).toBe('notification-role-matrix.pdf');
  });
  it('one check mark per enabled role on an enabled rule; none on a disabled rule', async () => {
    await exportNotificationMatrixPdf(rules, roles, categories);
    const checks = textsOf(lastPdf()).filter((x) => x === '✓');
    // Quote sold: 2, Deposit verified: 1, Legacy (disabled): 0, + 1 in the legend
    expect(checks).toHaveLength(4);
  });
  it('legend uses abbreviations for known roles and the label for unknown ones; page numbers on every page', async () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ label: `Rule ${i}`, _category: 'Sales', enabled: i % 2 === 0, channels: ['email'], enabled_roles: ['admin'] }));
    await exportNotificationMatrixPdf(many, roles, categories);
    const pdf = lastPdf();
    const t = textsOf(pdf);
    expect(t).toContain('Admin = Administrator   ·   ');
    expect(t).toContain('QA Lead = QA Lead');
    expect(pdf.pages).toBeGreaterThan(1);
    for (let p = 1; p <= pdf.pages; p++) expect(textsOf(pdf, p)).toContain(`Page ${p} of ${pdf.pages}`);
  });
});

describe('exportBillableReportPdf', () => {
  const items = [
    { quoteNumber: 'Q-1001', customerName: 'Customer A', renovationType: 'Full Kitchen Renovation', store: '7001',
      jobTotal: 25000, paymentLabel: 'P1 Deposit (40%)', commission: 1234.5, verifiedDate: '2026-11-03T14:00:00Z' },
    { quoteNumber: 'Q-1002', customerName: 'Customer With A Really Long Name Inc', jobTotal: 9999.999, paymentLabel: 'P2', commission: 0.1 },
    { quoteNumber: 'Q-1003', commission: 0.2 },
  ];
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
  });
  it('does nothing for no items', async () => {
    await exportBillableReportPdf({ items: [], user: {} });
    await exportBillableReportPdf({ items: null });
    expect(pdfs).toHaveLength(0);
  });
  it('consultant block, total to the cent, stage count and money columns', async () => {
    await exportBillableReportPdf({ items, user: { full_name: 'Rep One', email: 'rep@x.test', gst_number: '123456789RT0001' } });
    const pdf = lastPdf();
    const t = textsOf(pdf);
    expect(t).toEqual(expect.arrayContaining(['Tri Coast Renovations', 'Billable Commissions Report', 'Rep One', 'rep@x.test',
      'GST / Tax #: 123456789RT0001', '3 payment stages']));
    expect(t.filter((x) => x === '$1,234.80')).toHaveLength(2); // headline + TOTAL row; 1234.5 + 0.1 + 0.2
    expect(t).toContain('$25,000.00');
    expect(t).toContain('$10,000.00'); // 9999.999 rounds up
    expect(t).toContain('$0.00'); // missing job total
    expect(t).toContain('Nov 3');
    expect(t).toContain('TOTAL');
    expect(t.some((x) => x.startsWith('Customer With') && x.endsWith('…'))).toBe(true);
    expect(t).toContain('Tri Coast Renovations — Confidential consultant billing report');
    expect(pdf.saved).toMatch(/^Billable-Commissions-\d{4}-\d{2}-\d{2}\.pdf$/);
    expect(pdf.images).toHaveLength(0); // logo fetch failed -> no image, report still produced
  });
  it('singular stage label, dash for a missing name, and a logo when the fetch works', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['png'], { type: 'image/png' }) })));
    await exportBillableReportPdf({ items: [items[0]], user: null });
    const pdf = lastPdf();
    expect(textsOf(pdf)).toEqual(expect.arrayContaining(['1 payment stage', '—']));
    expect(pdf.images).toHaveLength(1);
    expect(pdf.images[0].args[0]).toMatch(/^data:image\/png;base64,/);
  });
  it('long reports page-break with the header repeated, and the footer shows the last page number', async () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ quoteNumber: `Q-${i}`, commission: 10 }));
    await exportBillableReportPdf({ items: many, user: { full_name: 'Rep' } });
    const pdf = lastPdf();
    expect(pdf.pages).toBe(2);
    expect(textsOf(pdf, 2)).toContain('Quote #');
    expect(textsOf(pdf, 2)).toContain('$400.00');
    expect(textsOf(pdf, 2)).toContain('Page 2');
    expect(textsOf(pdf, 1).some((x) => x.startsWith('Page'))).toBe(false); // page 1 has no footer/number
  });
  // NEW-G6-2: BRAND.primary is [18, 90, 54] — the HSL triple of the brand orange
  // (src/lib/exportBillableReportPdf.js:10, comment "hsl(18 90% 54%)") — but jsPDF's
  // setTextColor/setFillColor take RGB, so the total prints in dark green and the
  // "navy" header ([220, 50, 18]) prints orange-red.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G6-2: the headline total is drawn in the brand orange (RGB ~242,101,34), not RGB 18,90,54', async () => {
    await exportBillableReportPdf({ items: [items[0]], user: {} });
    const colors = lastPdf().colors.filter((c) => c[0] === 'text').map((c) => c.slice(1).join(','));
    expect(colors).not.toContain('18,90,54');
  });
});

describe('exportDomToPdf', () => {
  it('returns null for no element', async () => {
    expect(await buildPdfFromElement(null)).toBeNull();
    await exportDomToPdf(null);
    expect(pdfs).toHaveLength(0);
  });
  it('rasterises at 2x and splits a 3000x1000 canvas over 3 A4 pages', async () => {
    const el = document.createElement('div');
    const pdf = await buildPdfFromElement(el);
    expect(html2canvas).toHaveBeenCalledWith(el, expect.objectContaining({ scale: 2, backgroundColor: '#ffffff', useCORS: true }));
    // image height = 3000 * 595.28 / 1000 = 1785.84pt; A4 page = 841.89pt -> 3 pages
    expect(pdf.pages).toBe(3);
    expect(pdf.images.map((i) => Math.round(i.args[3]))).toEqual([0, -842, -1684]);
  });
  it('adds .pdf to the filename when missing', async () => {
    await exportDomToPdf(document.createElement('div'), 'kpi-report');
    expect(lastPdf().saved).toBe('kpi-report.pdf');
    await exportDomToPdf(document.createElement('div'));
    expect(lastPdf().saved).toBe('analytics.pdf');
  });
});

describe('heicToPdf', () => {
  it('recognises HEIC/HEIF by MIME type or extension', () => {
    expect(isHeicFile({ name: 'IMG_1.HEIC', type: '' })).toBe(true);
    expect(isHeicFile({ name: 'x.bin', type: 'image/heif-sequence' })).toBe(true);
    expect(isHeicFile({ name: 'photo.heif' })).toBe(true);
    expect(isHeicFile({ name: 'photo.jpg', type: 'image/jpeg' })).toBe(false);
    expect(isHeicFile(null)).toBe(false);
  });
  it('converts to a one-page PDF sized to the image, landscape when wider', async () => {
    const OrigImage = window.Image;
    window.Image = class { set src(v) { this.naturalWidth = 4032; this.naturalHeight = 3024; setTimeout(() => this.onload()); } };
    try {
      const file = new File(['heic-bytes'], 'Kitchen.HEIC', { type: 'image/heic' });
      const out = await heicFileToPdf(file);
      expect(heic2any).toHaveBeenCalledWith({ blob: file, toType: 'image/jpeg', quality: 0.92 });
      expect(out.name).toBe('Kitchen.pdf');
      expect(out.type).toBe('application/pdf');
      const pdf = lastPdf();
      expect(pdf.opts).toMatchObject({ orientation: 'landscape', unit: 'px', format: [4032, 3024] });
      expect(pdf.images[0].args.slice(1)).toEqual(['JPEG', 0, 0, 4032, 3024]);
    } finally {
      window.Image = OrigImage;
    }
  });
});
