/**
 * Modules covered: src/lib/catalogMatching.js, src/lib/contractorScopePricing.js,
 * src/lib/installerPricingModes.js, src/lib/installerScopeItems.js,
 * src/lib/afsInlineChanges.js, src/lib/getScopeDesc.js, src/lib/permitItems.js,
 * src/lib/formatQuoteAddress.js, src/lib/quoteCity.js.
 * Findings: M2 family (sub-region pricing fallback), NEW-G4-7 (a catalog line
 * with a % price adjustment stores fractions of a cent), NEW-G4-8 (job city
 * inferred from a 4-part address is the province).
 *
 * Plain English: the catalog panel builds the server query for a quote's
 * renovation type, region (sub-region -> parent region, Quebec -> Ontario
 * fallback), trade and search text, picks one row per service preferring the
 * quote's own region, and turns a catalog row into a quote line. A regional
 * price adjustment (e.g. +10%) is applied without rounding, so the stored unit
 * price / line total carry fractions of a cent ($109.989 x 3 = $329.967),
 * against the "round to cents at each stored step" rule. Also covered: the
 * subcontractor custom scope prices, the installer document pricing options,
 * which lines go on each trade's scope document, the final-PO AFS change
 * comparison, trade descriptions, the building-permit notice and address /
 * city display.
 */
import { describe, it, expect } from 'vitest';
import { CONSTRUCTION_ORDER } from '@/lib/quoteUtils';
import {
  TRADES, CATALOG_FIELDS, renovationScope, isCompatibleRenovation, catalogRegionClause, escapeRegex, buildCatalogFilter,
  primaryTrade, catalogKeys, existingCatalogKeys, catalogKey, dedupeCatalogRows, buildLineFromCatalog, findDuplicateLine,
} from '@/lib/catalogMatching';
import {
  SCOPE_TRADES, buildScopePriceIndex, findContractorScopePrice, contractorScopePricePatch, standardScopePrice,
} from '@/lib/contractorScopePricing';
import {
  INSTALLER_PRICING_KEYS, CONTRACTOR_PRICING_OPTIONS, normalizeContractorPricingOptions, contractorPricingOptionsLabel,
  DEFAULT_INSTALLER_PRICING_OPTIONS, INSTALLER_SHARE_PRICING_CHOICES, sharePricingChoice, withSharePricingChoice,
  normalizePricingOptions, primaryPricingMode, pricingOptionLabel, pricingOptionsLabel, scopePricingOptions,
} from '@/lib/installerPricingModes';
import { tradeItemsFor, generalLabourScopeItems } from '@/lib/installerScopeItems';
import { summarizeAfsChanges, applyAfsChangesToMaterials, buildAfsChangeMap } from '@/lib/afsInlineChanges';
import { getScopeDesc, getItemTrade } from '@/lib/getScopeDesc';
import { requiresPermit, permitItems, buildPermitNoticeHtml, PERMIT_MESSAGE } from '@/lib/permitItems';
import { formatQuoteAddress, formatQuoteFullAddress } from '@/lib/formatQuoteAddress';
import resolveQuoteCityDefault, { resolveQuoteCity } from '@/lib/quoteCity';

// ---------------------------------------------------------------------------
describe('catalogMatching: renovation scope and query', () => {
  it('renovation scope: Home Renos -> Full Kitchen; AFS and blank have no catalog scope', () => {
    expect(renovationScope('Home Renos')).toBe('Full Kitchen Renovation');
    expect(renovationScope('Bathroom')).toBe('Bathroom');
    expect(renovationScope('AFS Add-on')).toBe('');
    expect(renovationScope('')).toBe('');
    expect(isCompatibleRenovation('Full Kitchen Renovation', 'Home Renos')).toBe(true);
    expect(isCompatibleRenovation('All', 'Bathroom')).toBe(true);
    expect(isCompatibleRenovation(null, 'Bathroom')).toBe(true);
    expect(isCompatibleRenovation('Kitchen', 'Bathroom')).toBe(false);
    expect(isCompatibleRenovation('All', 'AFS Add-on')).toBe(false);
  });

  it('region clause: sub-region + parent region + universal; Quebec falls back to Ontario', () => {
    expect(catalogRegionClause('Calgary').$in).toEqual(['Calgary', 'Alberta', 'All', '', null]);
    expect(catalogRegionClause('vancouver - mainland').$in).toEqual(['vancouver - mainland', 'British Columbia', 'All', '', null]);
    expect(catalogRegionClause('Montreal').$in).toEqual(['Montreal', 'Quebec', 'All', '', null, 'Ontario']);
    expect(catalogRegionClause('Ontario').$in).toEqual(['Ontario', 'All', '', null]);
    expect(catalogRegionClause('  ')).toBe(null);
    expect(catalogRegionClause()).toBe(null);
  });

  it('regex escaping', () => {
    expect(escapeRegex('2x4 (stud) $5.00+')).toBe('2x4 \\(stud\\) \\$5\\.00\\+');
    expect(new RegExp(escapeRegex('a.b')).test('axb')).toBe(false);
  });

  it('full filter: renovation, region, trade with a price, search across name/title/description/number', () => {
    const f = buildCatalogFilter({ renovationType: 'Bathroom', region: 'Ottawa', trade: 'Plumbing', term: ' p-trap ' });
    expect(f.renovation_type).toEqual({ $in: ['Bathroom', 'All', '', null] });
    expect(f.region.$in).toEqual(['Ottawa', 'Ontario', 'All', '', null]);
    expect(f.plumbing).toEqual({ $gt: 0 });
    expect(f.$or).toEqual([
      { line_item: { $regex: 'p-trap', $options: 'i' } },
      { title: { $regex: 'p-trap', $options: 'i' } },
      { description: { $regex: 'p-trap', $options: 'i' } },
      { service_number: { $regex: 'p-trap' } },
    ]);
    expect(buildCatalogFilter({})).toEqual({});
    expect(buildCatalogFilter({ trade: 'Tile' })).toEqual({});
    expect(TRADES).toEqual(SCOPE_TRADES);
    expect(CATALOG_FIELDS).toContain('hvac_description');
  });
});

describe('catalogMatching: identity, dedupe and duplicates', () => {
  it('primary trade: first priced of Plumbing > Electrical > HVAC > Labour', () => {
    expect(primaryTrade({ labour: 100, hvac: 5 })).toBe('HVAC');
    expect(primaryTrade({ labour: 100, electrical: 1, plumbing: 1 })).toBe('Plumbing');
    expect(primaryTrade({ labour: 100 })).toBe('Labour');
    expect(primaryTrade({})).toBe('Custom');
    expect(primaryTrade(null)).toBe('Custom');
  });

  it('keys: service number first, then name + section (trimmed, lower-cased)', () => {
    expect(catalogKeys({ service_number: ' 101 ', line_item: ' Remove Tub ', title: 'Demolition' }))
      .toEqual(['n:101', 'l:remove tub|demolition']);
    expect(catalogKeys({ line_item_name: 'X', service_type: 'Y' })).toEqual(['l:x|y']);
    expect(catalogKeys(null)).toEqual([]);
    expect(catalogKey({ service_number: 7, line_item: 'A' })).toBe('n:7');
    expect(catalogKey({ line_item: 'A' })).toBe('l:a|');
    expect(catalogKey({})).toBe('');
    expect(catalogKey(null)).toBe('');
    expect([...existingCatalogKeys([{ service_number: '1' }, { line_item_name: 'b', category: 'c' }])]).toEqual(['n:1', 'l:b|']);
  });

  it('dedupe keeps the row priced for the quote region: exact > parent > All > other', () => {
    const rows = [
      { service_number: '1', region: 'Ontario', unit_price: 100 },
      { service_number: '1', region: 'All', unit_price: 90 },
      { service_number: '1', region: 'GTA', unit_price: 120 },
      { service_number: '2', region: 'Alberta', unit_price: 50 },
      { service_number: '2', region: 'All', unit_price: 55 },
      { region: 'All' }, // no identity -> dropped
    ];
    const r = dedupeCatalogRows(rows, 'GTA');
    expect(r.map((x) => [x.service_number, x.unit_price])).toEqual([['1', 120], ['2', 55]]);
    expect(dedupeCatalogRows(rows, 'Ontario').map((x) => x.unit_price)).toEqual([100, 55]);
    expect(dedupeCatalogRows(rows).map((x) => x.unit_price)).toEqual([100, 50]); // no region: first row wins
    expect(dedupeCatalogRows()).toEqual([]);
  });

  it('catalog row -> quote line: shape, trade prices, construction-order sort', () => {
    const svc = {
      service_number: 205, renovation_type: 'Bathroom', title: 'Plumbing', line_item: 'Install toilet', description: 'Supply & install',
      unit_price: 350, labour: 0, plumbing: 350, electrical: 0, hvac: 0, plumbing_description: 'Set toilet',
    };
    const line = buildLineFromCatalog(svc, { quantity: 2, quoteId: 'q1' });
    expect(line).toMatchObject({
      category: 'Plumbing', service_type: 'Plumbing', line_item_name: 'Install toilet', quantity: 2, unit_price: 350, total_price: 700,
      is_custom: false, is_optional: false, approval_status: 'N/A', service_number: '205', quote_id: 'q1', plumbing_description: 'Set toilet',
      scope_labour_prices: { Labour: 0, Plumbing: 350, Electrical: 0, HVAC: 0 },
    });
    expect(line.sort_order).toBe(CONSTRUCTION_ORDER.indexOf('Plumbing') + 1);
    const odd = buildLineFromCatalog({ line_item: 'Odd', labour: 10 }, { quantity: 0 });
    expect(odd).toMatchObject({ category: 'Labour', quantity: 1, unit_price: 0, total_price: 0, sort_order: 0, service_number: '' });
  });

  it('Tub to Shower lines ignore the regional adjustment; others get it', () => {
    expect(buildLineFromCatalog({ unit_price: 100, renovation_type: 'Tub to Shower Conversion' }, { adjustmentPct: 10 }).unit_price).toBe(100);
    expect(buildLineFromCatalog({ unit_price: 100, renovation_type: 'Bathroom' }, { adjustmentPct: 10 }).unit_price).toBeCloseTo(110, 10);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G4-7: a +10% catalog line stores whole cents ($99.99 -> $109.99, x3 = $329.97)', () => {
    const line = buildLineFromCatalog({ unit_price: 99.99, renovation_type: 'Bathroom' }, { quantity: 3, adjustmentPct: 10 });
    expect(line.unit_price).toBe(109.99);
    expect(line.total_price).toBe(329.97);
  });

  it('pins today: unit price 109.989, total 329.967 (fractions of a cent)', () => {
    const line = buildLineFromCatalog({ unit_price: 99.99, renovation_type: 'Bathroom' }, { quantity: 3, adjustmentPct: 10 });
    expect(line.unit_price).toBeCloseTo(109.989, 9);
    expect(line.total_price).toBeCloseTo(329.967, 9);
  });

  it('duplicate detection by number or by name + section', () => {
    const lines = [null, { service_number: '205' }, { line_item_name: 'Paint walls', service_type: 'Painting', assigned_scopes: ['Labour'] }];
    expect(findDuplicateLine(lines, { service_number: 205 })).toBe(lines[1]);
    expect(findDuplicateLine(lines, { line_item: ' paint WALLS', title: 'painting' })).toBe(lines[2]);
    expect(findDuplicateLine(lines, { line_item: 'Paint walls', title: 'Trim' })).toBe(null);
    expect(findDuplicateLine(lines, {})).toBe(null);
    expect(findDuplicateLine(undefined, { service_number: 1 })).toBe(null);
  });
});

// ---------------------------------------------------------------------------
describe('contractorScopePricing', () => {
  const rows = [
    { subcontractor_name: ' Pipe Co ', service_number: '205', trade: 'Plumbing', custom_price: '320' },
    { subcontractor_name: 'Pipe Co', line_item: 'Install Toilet', trade: 'Plumbing', custom_price: 0 },
    { subcontractor_name: 'Pipe Co', line_item: 'Run line', trade: 'Gas', custom_price: 50 }, // unknown trade
    { subcontractor_name: 'Pipe Co', service_number: '9', trade: 'Labour', custom_price: '' },
    { subcontractor_name: 'Pipe Co', service_number: '9', trade: 'HVAC', custom_price: 'abc' },
    { subcontractor_name: '', service_number: '9', trade: 'HVAC', custom_price: 5 },
    null,
  ];
  const index = buildScopePriceIndex(rows);

  it('index keeps only valid priced rows (a $0 override is kept)', () => {
    expect([...index.byServiceNumber.entries()]).toEqual([['pipe co|205|Plumbing', 320]]);
    expect([...index.byLineItem.entries()]).toEqual([['pipe co|install toilet|Plumbing', 0]]);
    expect(buildScopePriceIndex().byServiceNumber.size).toBe(0);
  });

  it('lookup: service number first, then line item name; null when none', () => {
    expect(findContractorScopePrice(index, 'PIPE CO', { service_number: '205', line_item_name: 'Install toilet' }, 'Plumbing')).toBe(320);
    expect(findContractorScopePrice(index, 'Pipe Co', { serviceNumber: '999', line_item: 'install toilet' }, 'Plumbing')).toBe(0);
    expect(findContractorScopePrice(index, 'Pipe Co', { service_number: '205' }, 'Labour')).toBe(null);
    expect(findContractorScopePrice(index, 'Other', { service_number: '205' }, 'Plumbing')).toBe(null);
    expect(findContractorScopePrice(null, 'Pipe Co', {}, 'Plumbing')).toBe(null);
    expect(findContractorScopePrice(index, '', {}, 'Plumbing')).toBe(null);
  });

  it('patch only touches the overridden trade', () => {
    const item = { service_number: '205', scope_labour_prices: { Labour: 100, Plumbing: 350 } };
    expect(contractorScopePricePatch(index, 'Pipe Co', item, 'Plumbing')).toEqual({ scope_labour_prices: { Labour: 100, Plumbing: 320 } });
    expect(contractorScopePricePatch(index, 'Pipe Co', { service_number: '205' }, 'Plumbing')).toEqual({ scope_labour_prices: { Plumbing: 320 } });
    expect(contractorScopePricePatch(index, 'Nobody', item, 'Plumbing')).toEqual({});
  });

  it('standard price per trade', () => {
    expect(standardScopePrice({ hvac: '75.5' }, 'HVAC')).toBe(75.5);
    expect(standardScopePrice({}, 'Labour')).toBe(0);
    expect(standardScopePrice({ labour: 5 }, 'Tile')).toBe(0);
    expect(standardScopePrice(null, 'Labour')).toBe(0);
  });
});

// ---------------------------------------------------------------------------
describe('installerPricingModes', () => {
  it('normalising: unknown keys dropped, duplicates removed, empty -> default (totals only + line amounts)', () => {
    expect(normalizePricingOptions(['no_pricing', 'bogus', 'no_pricing'])).toEqual(['no_pricing']);
    expect(normalizePricingOptions('mgmt_only')).toEqual(['mgmt_only']);
    expect(normalizePricingOptions(null)).toEqual(DEFAULT_INSTALLER_PRICING_OPTIONS);
    expect(normalizePricingOptions('')).toEqual(['totals_only', 'line_amounts']);
    expect(INSTALLER_PRICING_KEYS).toHaveLength(6);
  });

  it('contractor documents never offer line amounts', () => {
    expect(CONTRACTOR_PRICING_OPTIONS.map((o) => o.key)).not.toContain('line_amounts');
    expect(normalizeContractorPricingOptions(['line_amounts'])).toEqual(['totals_only']);
    expect(normalizeContractorPricingOptions(['totals_mgmt', 'line_amounts', 'general_labour'])).toEqual(['totals_mgmt', 'general_labour']);
    expect(contractorPricingOptionsLabel(['totals_mgmt', 'general_labour'])).toBe('Totals & Mgmt Fee + General labour');
  });

  it('share choices replace only the totals treatment', () => {
    expect(INSTALLER_SHARE_PRICING_CHOICES.map((c) => c.key)).toEqual(['totals_only', 'no_pricing']);
    expect(sharePricingChoice(['no_pricing'])).toBe('no_pricing');
    expect(sharePricingChoice(['totals_mgmt'])).toBe('totals_only');
    expect(withSharePricingChoice(['totals_mgmt', 'line_amounts', 'general_labour'], 'no_pricing')).toEqual(['no_pricing', 'general_labour']);
    expect(withSharePricingChoice(['no_pricing'], 'anything')).toEqual(['totals_only']);
  });

  it('legacy primary mode and labels', () => {
    expect(primaryPricingMode(['line_amounts', 'mgmt_only'])).toBe('mgmt_only');
    expect(primaryPricingMode(['line_amounts'])).toBe('totals_only');
    expect(pricingOptionLabel('no_pricing')).toBe('No Pricing');
    expect(pricingOptionLabel('mystery')).toBe('mystery');
    expect(pricingOptionsLabel()).toBe('Totals Only + Line item total amounts');
  });

  it('document options for each treatment', () => {
    expect(scopePricingOptions(['totals_mgmt'])).toEqual({
      showPrices: true, showLineAmounts: false, showTotals: true, showMgmtFeeOnly: false, hideMgmtFeeFromItems: false, includeGeneralLabour: false,
    });
    expect(scopePricingOptions(['mgmt_only'])).toMatchObject({ showMgmtFeeOnly: true, hideMgmtFeeFromItems: true, showTotals: true });
    expect(scopePricingOptions(['mgmt_only', 'totals_only'])).toMatchObject({ showMgmtFeeOnly: false });
    expect(scopePricingOptions(['line_amounts', 'general_labour'])).toMatchObject({ showPrices: true, showLineAmounts: true, showTotals: false, includeGeneralLabour: true });
    expect(scopePricingOptions(['no_pricing', 'line_amounts', 'general_labour', 'totals_mgmt'])).toEqual({
      showPrices: false, showLineAmounts: false, showTotals: false, showMgmtFeeOnly: false, hideMgmtFeeFromItems: true, includeGeneralLabour: false,
    });
  });
});

describe('installerScopeItems', () => {
  const services = [
    { id: 1, service_type: 'Demolition', unit_price: 500 },
    { id: 2, category: 'Plumbing', scope_labour_prices: { Plumbing: 300 } },
    { id: 3, service_type: 'Electrical', unit_price: 200, scope_labour_prices: { Electrical: 200, Labour: 50 } },
    { id: 4, service_type: 'Tile', assigned_scopes: ['Labour', 'Plumbing'] },
    { id: 5, service_type: 'Painting', unit_price: 0 },
  ];

  it('Labour takes every non-plumbing/electrical/HVAC line with labour or a price', () => {
    expect(tradeItemsFor(services, 'Labour').map((s) => s.id)).toEqual([1, 4]);
  });

  it('other trades take assigned or priced lines', () => {
    expect(tradeItemsFor(services, 'Plumbing').map((s) => s.id)).toEqual([2, 4]);
    expect(tradeItemsFor(services, 'Electrical').map((s) => s.id)).toEqual([3]);
    expect(tradeItemsFor(null, 'HVAC')).toEqual([]);
  });

  it('general labour add-on: Labour scope on a non-Labour document only', () => {
    expect(generalLabourScopeItems(services, 'Plumbing').map((s) => s.id)).toEqual([1, 4]);
    expect(generalLabourScopeItems(services, 'Labour')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
describe('afsInlineChanges', () => {
  const parents = [
    { id: 'm1', material: 'Porcelain Tile', sku: '1001', description: 'Grey', quantity: 20, unit_price: 2.98 },
    { id: 'm2', material: 'Grout', sku: 'G-1', quantity: 5, unit_price: 12 },
    { id: 'm3', material: 'Vanity', sku: 'V-9', quantity: 1, unit_price: 600 },
  ];

  it('summary line', () => {
    expect(summarizeAfsChanges([
      { label: 'Quantity', from: '20', to: '24' }, { label: 'Unit price', from: '$2.98', to: '$3.49' }, { label: 'SKU', from: 'a', to: 'b' },
    ])).toBe('Qty 20 → 24 · Price $2.98 → $3.49 · SKU a → b');
    expect(summarizeAfsChanges(null)).toBe('');
  });

  it('final PO values: latest AFS change applied, removed lines flagged, unmatched rows ignored', () => {
    const rows = [
      { id: 'r-new', type: 'adjusted', material: 'porcelain tile', sku: '1001', qty: 24, newUnitPrice: 3.49, addonCreated: '2026-04-02' },
      { id: 'r-old', type: 'adjusted', material: 'Porcelain Tile', sku: '1001', qty: 22, addonCreated: '2026-04-01', amount: 66 },
      { id: 'r-rm', type: 'removed', origMaterial: 'Vanity', origSku: 'V-9', material: 'x' },
      { id: 'r-nomatch', material: 'Faucet', sku: 'F-1', qty: 1, amount: 100 },
      { id: 'r-same', material: 'Grout', sku: 'G-1', qty: 5, newUnitPrice: 12.001 },
      { id: 'r-blank' },
    ];
    const out = applyAfsChangesToMaterials(rows, parents);
    expect(out[0]).toMatchObject({ id: 'm1', quantity: 24, unit_price: 3.49, _afsUpdated: true, _afsRowIds: ['r-new'] });
    expect(out[0].material).toBe('Porcelain Tile'); // case-only difference is not a change
    expect(out[1]).toBe(parents[1]); // within half a cent -> unchanged
    expect(out[2]).toMatchObject({ _afsRemoved: true, _afsUpdated: true });
  });

  it('a change of name / SKU / description / unit from amount', () => {
    const out = applyAfsChangesToMaterials(
      [{ id: 'r', origSku: 'G-1', material: 'Epoxy Grout', sku: 'G-2', description: 'White', qty: 4, amount: 60 }], parents,
    );
    expect(out[1]).toMatchObject({ material: 'Epoxy Grout', sku: 'G-2', description: 'White', quantity: 4, unit_price: 15 });
    expect(applyAfsChangesToMaterials([], parents)).toBe(parents);
    expect(applyAfsChangesToMaterials([{ id: 'x', material: 'zzz' }], parents)).toBe(parents);
    expect(applyAfsChangesToMaterials([{ id: 'x' }], null)).toEqual([]);
  });

  it('change map: Qty 20 -> 24 and Price $2.98 -> $3.49, labelled with the add-on number', () => {
    const map = buildAfsChangeMap([
      { id: 'r1', type: 'adjusted', material: 'Porcelain Tile', sku: '1001', qty: 24, newUnitPrice: 3.49, addonNumber: 'Q-1-AFS1' },
    ], parents);
    expect(map.get('m1')).toEqual({
      label: 'AFS price / scope adjustment · Q-1-AFS1',
      changes: [
        { key: 'quantity', label: 'Quantity', from: '20', to: '24' },
        { key: 'unit_price', label: 'Unit price', from: '$2.98', to: '$3.49' },
      ],
    });
    expect(summarizeAfsChanges(map.get('m1').changes)).toBe('Qty 20 → 24 · Price $2.98 → $3.49');
  });

  it('change map: original price from the archive, text changes, merging two add-ons without repeats', () => {
    const map = buildAfsChangeMap([
      { id: 'a', type: 'added', origMaterial: 'Grout', origSku: 'G-1', material: 'Epoxy Grout', sku: 'G-2', origQty: 5, original: 50, qty: 5, amount: 75, origDescription: '', description: 'White' },
      { id: 'b', type: 'removed', material: 'Epoxy Grout', origSku: 'G-1', origMaterial: 'Grout', sku: 'G-2', qty: 0 },
      { id: 'c', type: 'odd', origSku: 'G-1', origMaterial: 'Grout', material: 'Grout', sku: 'G-3', addonNumber: 'Q-1-AFS2' },
    ], parents);
    const e = map.get('m2');
    expect(e.changes).toEqual([
      { key: 'material', label: 'Material', from: 'Grout', to: 'Epoxy Grout' },
      { key: 'sku', label: 'SKU', from: 'G-1', to: 'G-2' },
      { key: 'description', label: 'Description', from: '—', to: 'White' },
      { key: 'unit_price', label: 'Unit price', from: '$10.00', to: '$15.00' },
      { key: 'sku', label: 'SKU', from: 'G-1', to: 'G-3' },
    ]);
    expect(e.label).toBe('Added after signing + Removed after signing + AFS price / scope adjustment · Q-1-AFS2');
  });

  it('change map: nothing comparable -> no entry; empty inputs -> empty map', () => {
    expect(buildAfsChangeMap([{ id: 'x', material: 'Vanity', sku: 'V-9', qty: 1 }], parents).size).toBe(0);
    expect(buildAfsChangeMap([], parents).size).toBe(0);
    expect(buildAfsChangeMap([{ material: 'x' }], []).size).toBe(0);
    expect(buildAfsChangeMap([{ material: 'Nope' }], parents).size).toBe(0);
  });
});

// ---------------------------------------------------------------------------
describe('getScopeDesc', () => {
  const s = {
    line_item_name: 'Rough-in', description: 'Generic', plumbing_description: 'Plumb desc', electrical_description: 'Elec desc',
    hvac_description: 'HVAC desc', labour_description: 'Labour desc',
  };

  it('scheduling override (JSON string or object) wins for that trade only', () => {
    expect(getScopeDesc({ ...s, scope_description: '{"Plumbing":"Edited plumbing"}' }, 'Plumbing')).toBe('Edited plumbing');
    expect(getScopeDesc({ ...s, scope_description: { HVAC: 'Edited HVAC' } }, 'HVAC')).toBe('Edited HVAC');
    expect(getScopeDesc({ ...s, scope_description: '{"Plumbing":"x"}' }, 'Electrical')).toBe('Elec desc');
    expect(getScopeDesc({ ...s, scope_description: 'not json' }, 'Labour')).toBe('Labour desc');
  });

  it('falls back to trade description, then generic, then the line name', () => {
    expect(getScopeDesc(s, 'Plumbing')).toBe('Plumb desc');
    expect(getScopeDesc(s, 'HVAC')).toBe('HVAC desc');
    expect(getScopeDesc({ description: 'Generic' }, 'Plumbing')).toBe('Generic');
    expect(getScopeDesc({ line_item_name: 'Only name' }, 'Tile')).toBe('Only name');
    expect(getScopeDesc({}, 'Labour')).toBe('');
  });

  it('item trade: AFS original trade > assigned scope > highest trade price > category > Labour', () => {
    expect(getItemTrade({ _afs_original_trade_prices: { Electrical: 0 }, assigned_scopes: ['Plumbing'] })).toBe('Electrical');
    expect(getItemTrade({ _afs_original_trade_prices: {}, assigned_scopes: ['Plumbing'] })).toBe('Plumbing');
    expect(getItemTrade({ scope_labour_prices: { Labour: 100, HVAC: 300, Plumbing: 200 } })).toBe('HVAC');
    expect(getItemTrade({ category: 'Electrical', scope_labour_prices: { Labour: 0 } })).toBe('Electrical');
    expect(getItemTrade({ service_type: 'Tile' })).toBe('Labour');
  });
});

describe('permitItems', () => {
  const lvl = { line_item_name: "Load bearing wall removal up to 10' with engineered LVL beam" };

  it('only the load-bearing removal up to 10 ft with an LVL/beam needs a permit', () => {
    expect(requiresPermit(lvl)).toBe(true);
    expect(requiresPermit({ line_item_name: 'Load-bearing wall removal', description: 'up to 10’ span, beam' })).toBe(true);
    expect(requiresPermit({ line_item_name: "Non load bearing wall removal up to 10' LVL" })).toBe(false);
    expect(requiresPermit({ line_item_name: "Load bearing wall removal up to 16' with LVL beam" })).toBe(false);
    expect(requiresPermit({ line_item_name: "Flush beam additional to load bearing wall removal up to 10' LVL" })).toBe(false);
    expect(requiresPermit({ line_item_name: "Load bearing wall removal up to 10'" })).toBe(false); // no beam
    expect(requiresPermit({ line_item_name: 'Paint' })).toBe(false);
    expect(requiresPermit(null)).toBe(false);
  });

  it('notice block lists the items (escaped) and names the trade', () => {
    expect(buildPermitNoticeHtml([{ line_item_name: 'Paint' }], 'Labour')).toBe('');
    const html = buildPermitNoticeHtml([lvl, { line_item_name: 'Paint' }, { description: "Load bearing wall removal <10'> 10 ft LVL" }], 'Labour & Co');
    expect(html).toContain('Building Permit Required');
    expect(html).toContain(PERMIT_MESSAGE);
    expect(html).toContain("<li>Load bearing wall removal up to 10' with engineered LVL beam</li>");
    expect(html).toContain('&lt;10\'&gt;');
    expect(html).toContain('before Labour &amp; Co work');
    expect(permitItems(null)).toEqual([]);
    expect(permitItems()).toEqual([]);
  });
});

describe('formatQuoteAddress / quoteCity', () => {
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G4-8: a "street, city, province, postal" address yields the city (Calgary)', () => {
    expect(resolveQuoteCity(null, { address: '1 A St, Calgary, AB, T2P 1J9' })).toBe('Calgary');
  });

  it('pins today: the 4-part address yields the province "AB" as the city', () => {
    expect(resolveQuoteCity(null, { address: '1 A St, Calgary, AB, T2P 1J9' })).toBe('AB');
  });

  it('address joins street, city and postal code, skipping blanks', () => {
    expect(formatQuoteAddress({ customer_address: ' 1 Test St ', customer_city: 'Brampton', customer_postal_code: 'L6T 5J6' })).toBe('1 Test St, Brampton, L6T 5J6');
    expect(formatQuoteAddress({ customer_address: '1 Test St', customer_city: '' })).toBe('1 Test St');
    expect(formatQuoteAddress(null)).toBe('');
  });

  it('full address adds the province (or region) and skips parts already inside an earlier part', () => {
    expect(formatQuoteFullAddress({ customer_address: '1 Test St', customer_city: 'Surrey', customer_province: 'BC', customer_postal_code: 'V3S 6N3' }))
      .toBe('1 Test St, Surrey, BC, V3S 6N3');
    expect(formatQuoteFullAddress({ customer_address: '15 TEST PL SURREY, BC V3S 6N3', customer_city: 'Surrey', region: 'BC', customer_postal_code: 'v3s 6n3' }))
      .toBe('15 TEST PL SURREY, BC V3S 6N3');
    expect(formatQuoteFullAddress({ customer_city: 'Calgary', region: 'Alberta' })).toBe('Calgary, Alberta');
    expect(formatQuoteFullAddress(undefined)).toBe('');
  });

  it('city: stored city, then the lead city, then inferred from a 3+ part address', () => {
    expect(resolveQuoteCity({ customer_city: ' Mississauga ' })).toBe('Mississauga');
    expect(resolveQuoteCity({}, { city: 'Oakville' })).toBe('Oakville');
    expect(resolveQuoteCity({ customer_address: '5 Test Line West, Mississauga, ON' })).toBe('Mississauga');
    expect(resolveQuoteCity({ customer_address: '1 A St, Calgary' })).toBe('');
    expect(resolveQuoteCityDefault()).toBe('');
  });
});
