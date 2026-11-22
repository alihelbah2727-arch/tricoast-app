/**
 * Modules covered: base44/shared/soldJobKpi.ts, base44/shared/reportingScope.ts,
 * base44/shared/installerPricing.ts, base44/shared/quoteSectionsDisplay.ts,
 * base44/shared/triCoastLogo.ts — each checked against its browser twin where
 * one exists (src/lib/kpiDefinitions.js, installerPricingModes.js,
 * quoteSectionsDisplay.js).
 *
 * Findings: D6 (UTC vs local dates) — NEW-G3-2: the server sold-job period
 * (soldJobDateKey) takes the first 10 characters of a timestamp, i.e. the UTC
 * day, while the browser (kpiSoldDate) parses it in local time. A job signed
 * at 11:30 pm Toronto time on Oct 31 counts in November on the server and in
 * October on the dashboard, although soldJobKpi.ts says "the two must agree".
 *
 * Plain English: these are the small rules behind reports — which date a sold
 * job is counted in, what revenue it brings (pre-tax), which regions a sales
 * manager may see, what pricing a trade's scope document shows, and how
 * multi-section quotes are grouped under section headings on contracts.
 */
import { describe, it, expect } from 'vitest';
import { SOLD_STATUSES, SOLD_DATE_CHAIN, soldJobDateKey, soldJobRevenue, isAfsAddOnQuote } from '../../base44/shared/soldJobKpi.ts';
import * as kpi from '@/lib/kpiDefinitions';
import { resolveReportingScope, scopedRegionFilter } from '../../base44/shared/reportingScope.ts';
import {
  INSTALLER_PRICING_KEYS, DEFAULT_PRICING_OPTIONS, normalizePricingOptions, primaryPricingMode, normalizePricingMode,
} from '../../base44/shared/installerPricing.ts';
import * as browserPricing from '@/lib/installerPricingModes';
import { sectionGroups, sectionBandHtml, sectionRowHtml, sectionedRows, sectionedLines } from '../../base44/shared/quoteSectionsDisplay.ts';
import * as browserSections from '@/lib/quoteSectionsDisplay';
import { TRICOAST_LOGO_URL, getTriCoastLogoImg } from '../../base44/shared/triCoastLogo.ts';

const localDayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

describe('soldJobKpi — period date', () => {
  it('uses the first date in the chain sold_date > signature > quote_date > created_date', () => {
    expect(SOLD_DATE_CHAIN).toEqual(kpi.SOLD_DATE_CHAIN);
    expect(SOLD_STATUSES).toEqual(kpi.SOLD_STATUSES);
    expect(soldJobDateKey({ sold_date: '2026-10-05', customer_signature_date: '2026-10-01', quote_date: '2026-09-01' })).toBe('2026-10-05');
    expect(soldJobDateKey({ customer_signature_date: '2026-10-09T14:00:00', quote_date: '2026-09-01' })).toBe('2026-10-09');
    expect(soldJobDateKey({ quote_date: '2026-10-11' })).toBe('2026-10-11');
    expect(soldJobDateKey({ created_date: '2026-10-12T08:00:00Z' })).toBe('2026-10-12');
  });

  it('skips empty and malformed values and returns null when nothing usable exists', () => {
    expect(soldJobDateKey({ sold_date: '', customer_signature_date: 'Oct 9', quote_date: '2026-10-11' })).toBe('2026-10-11');
    expect(soldJobDateKey({})).toBeNull();
    expect(soldJobDateKey(null)).toBeNull();
  });

  it('a date-only value lands on the same day as the browser dashboard', () => {
    for (const q of [{ sold_date: '2026-10-01' }, { quote_date: '2026-12-31' }]) {
      expect(soldJobDateKey(q)).toBe(localDayKey(kpi.kpiSoldDate(q)));
    }
  });

  // When fixed, change it.fails to it
  it.skipIf(new Date(2026, 9, 31, 23, 30).getTimezoneOffset() <= 0).fails(
    'KNOWN BUG NEW-G3-2 (D6): a late-evening local signature is counted on the same day by server and dashboard',
    () => {
      // 11:30 pm local on Oct 31, stored as a UTC timestamp (Nov 1 in UTC west of Greenwich).
      const q = { sold_date: new Date(2026, 9, 31, 23, 30).toISOString() };
      expect(soldJobDateKey(q)).toBe(localDayKey(kpi.kpiSoldDate(q)));
    },
  );
});

describe('soldJobKpi — revenue and AFS add-ons', () => {
  it('revenue is the pre-tax subtotal, with total only as a fallback', () => {
    expect(soldJobRevenue({ subtotal: 10000, total: 11300 })).toBe(10000);
    expect(soldJobRevenue({ subtotal: 0, total: 11300 })).toBe(11300);
    expect(soldJobRevenue({ total: '565.00' })).toBe(565);
    expect(soldJobRevenue({ subtotal: 'abc', total: null })).toBe(0);
    expect(soldJobRevenue(null)).toBe(0);
  });

  it('matches the browser revenue for numeric records', () => {
    for (const q of [{ subtotal: 10000, total: 11300 }, { subtotal: 0, total: 500 }, { subtotal: 1234.56 }, {}]) {
      expect(soldJobRevenue(q)).toBe(kpi.soldJobRevenue(q));
    }
  });

  it('an AFS add-on is a child quote of type "AFS Add-on" (same as the browser)', () => {
    const cases = [
      [{ parent_quote_id: 'p', renovation_type: 'AFS Add-on' }, true],
      [{ parent_quote_id: 'p', renovation_type: 'Bathroom' }, false],
      [{ renovation_type: 'AFS Add-on' }, false],
      [null, false],
    ];
    for (const [q, want] of cases) {
      expect(isAfsAddOnQuote(q)).toBe(want);
      expect(kpi.isAfsAddOnQuote(q)).toBe(want);
    }
  });
});

describe('reportingScope (server)', () => {
  it('admins and finance are unrestricted', () => {
    expect(resolveReportingScope({ role: 'admin' })).toEqual({ restricted: false, blocked: false, regions: [] });
    expect(resolveReportingScope({ role: 'finance', managed_regions: ['Ontario'] })).toEqual({ restricted: false, blocked: false, regions: [] });
    expect(resolveReportingScope(null).restricted).toBe(false);
  });

  it('a sales manager is limited to managed_regions; none (or only blanks) means blocked', () => {
    expect(resolveReportingScope({ role: 'sales_manager', managed_regions: ['Ontario', '', null, 'Calgary'] }))
      .toEqual({ restricted: true, blocked: false, regions: ['Ontario', 'Calgary'] });
    expect(resolveReportingScope({ role: 'sales_manager', managed_regions: ['', null] })).toEqual({ restricted: true, blocked: true, regions: [] });
    expect(resolveReportingScope({ role: 'sales_manager', managed_regions: 'Ontario' })).toEqual({ restricted: true, blocked: true, regions: [] });
  });

  it('scopedRegionFilter narrows a requested region to the allowed set', () => {
    const scope = { restricted: true, regions: ['Ontario', 'Calgary'] };
    expect(scopedRegionFilter(scope, 'Calgary')).toBe('Calgary');
    expect(scopedRegionFilter(scope, 'British Columbia')).toEqual({ $in: ['Ontario', 'Calgary'] });
    expect(scopedRegionFilter(scope, null)).toEqual({ $in: ['Ontario', 'Calgary'] });
    expect(scopedRegionFilter({ restricted: false, regions: [] }, 'Edmonton')).toBe('Edmonton');
    expect(scopedRegionFilter({ restricted: false, regions: [] }, null)).toBeNull();
  });
});

describe('installerPricing (server) and its browser twin', () => {
  it('keys and defaults match the browser list', () => {
    expect(INSTALLER_PRICING_KEYS).toEqual(browserPricing.INSTALLER_PRICING_KEYS);
    expect(DEFAULT_PRICING_OPTIONS).toEqual(browserPricing.DEFAULT_INSTALLER_PRICING_OPTIONS);
  });

  it('normalizes arrays, legacy single modes, junk and duplicates', () => {
    expect(normalizePricingOptions(['no_pricing', 'bogus', 'no_pricing', 7])).toEqual(['no_pricing']);
    expect(normalizePricingOptions('mgmt_only')).toEqual(['mgmt_only']);
    expect(normalizePricingOptions('')).toEqual(['totals_only', 'line_amounts']);
    expect(normalizePricingOptions(undefined)).toEqual(['totals_only', 'line_amounts']);
    expect(normalizePricingOptions(['bogus'])).toEqual(['totals_only', 'line_amounts']);
    const d = normalizePricingOptions(null);
    d.push('x');
    expect(DEFAULT_PRICING_OPTIONS).toEqual(['totals_only', 'line_amounts']); // default not mutated
  });

  it('primary mode is the first legacy totals treatment, else totals_only', () => {
    expect(primaryPricingMode(['line_amounts', 'mgmt_only', 'totals_mgmt'])).toBe('mgmt_only');
    expect(primaryPricingMode(['line_amounts', 'general_labour'])).toBe('totals_only');
    expect(normalizePricingMode('no_pricing')).toBe('no_pricing');
    expect(normalizePricingMode(['general_labour'])).toBe('totals_only');
  });

  it('server and browser agree on every case', () => {
    const cases = [['no_pricing', 'bogus'], 'mgmt_only', '', null, ['line_amounts', 'general_labour'], ['totals_mgmt', 'totals_mgmt']];
    for (const c of cases) {
      expect(normalizePricingOptions(c)).toEqual(browserPricing.normalizePricingOptions(c));
      expect(normalizePricingMode(c)).toBe(browserPricing.primaryPricingMode(c));
    }
  });
});

describe('quoteSectionsDisplay (server) and its browser twin', () => {
  const rows = [
    { id: 1, section_id: 'main', section_name: 'Main Bathroom' },
    { id: 2, section_id: 'ens', section_name: '  ' },
    { id: 3, section_id: 'main' },
    { id: 4 },
    null,
  ];

  it('groups by section in first-appearance order with fallback labels', () => {
    const g = sectionGroups(rows);
    expect(g.map((x) => [x.key, x.label, x.items.map((r) => r.id)])).toEqual([
      ['main', 'Main Bathroom', [1, 3]],
      ['ens', 'Renovation 2', [2]],
      ['default', 'Renovation 3', [4]],
    ]);
  });

  it('a single-section (or empty, or non-array) quote returns no groups', () => {
    expect(sectionGroups([{ section_id: 'a' }, { section_id: 'a' }])).toEqual([]);
    expect(sectionGroups([])).toEqual([]);
    expect(sectionGroups('nope')).toEqual([]);
    expect(sectionGroups()).toEqual([]);
  });

  it('server groups equal the browser groups', () => {
    const strip = (gs) => gs.map((x) => ({ key: x.key, label: x.label, ids: x.items.map((r) => r.id) }));
    expect(strip(sectionGroups(rows))).toEqual(strip(browserSections.sectionGroups(rows)));
    expect(sectionBandHtml('A')).toBe(browserSections.sectionBandHtml('A'));
    expect(sectionRowHtml('A', 3)).toBe(browserSections.sectionRowHtml('A', 3));
  });

  it('sectionedRows prefixes each section with its header; flat when single-section', () => {
    const render = (r) => `<r${r.id}>`;
    const head = (l) => `[${l}]`;
    expect(sectionedRows(rows.filter(Boolean), render, head)).toBe('[Main Bathroom]<r1><r3>[Renovation 2]<r2>[Renovation 3]<r4>');
    expect(sectionedRows([{ id: 9 }], render, head)).toBe('<r9>');
    expect(sectionedRows(null, render, head)).toBe('');
    expect(sectionRowHtml('X')).toContain('colspan="4"');
    expect(sectionBandHtml('Ensuite')).toContain('>Ensuite</div>');
  });

  it('sectionedLines returns label lines followed by the item lines', () => {
    const line = (r) => `- ${r.id}`;
    expect(sectionedLines(rows, line)).toEqual(['Main Bathroom', '- 1', '- 3', 'Renovation 2', '- 2', 'Renovation 3', '- 4']);
    expect(sectionedLines([{ id: 1 }, null], line)).toEqual(['- 1']);
    expect(sectionedLines(undefined, line)).toEqual([]);
  });
});

describe('triCoastLogo', () => {
  it('is a public HTTPS PNG (Outlook blocks data: URIs) wrapped in an img tag with the given style', () => {
    expect(TRICOAST_LOGO_URL).toMatch(/^https:\/\/.+\.png$/);
    expect(getTriCoastLogoImg('height:40px')).toBe(`<img src="${TRICOAST_LOGO_URL}" alt="Tri Coast Renovations" style="height:40px"/>`);
  });
});
