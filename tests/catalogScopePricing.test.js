import { describe, it, expect } from 'vitest';
import { pickCatalogRow, scopeFieldsFromCatalog, hasScopePricing } from '@/lib/catalogScopePricing';

// Regression: a line loaded from a quote template (or copied from another quote)
// carried the catalog unit price but no scope prices, so it dropped out of every
// trade scope document. The catalog row behind the line now supplies its trade
// prices and trades.
const rows = [
  { line_item: 'Supply dedicated line', title: 'Electrical', renovation_type: 'Full Kitchen Renovation', region: 'Ontario', labour: 0, plumbing: 0, electrical: 185, hvac: 0, service_number: '10.10.736' },
  { line_item: 'Install Gas Stove', title: 'Appliances', renovation_type: 'Full Kitchen Renovation', region: 'Alberta', labour: 225, plumbing: 0, electrical: 0, hvac: 0 },
  { line_item: 'Install Gas Stove', title: 'Appliances', renovation_type: 'Full Kitchen Renovation', region: 'Ontario', labour: 225, plumbing: 0, electrical: 0, hvac: 0 },
  { line_item: 'Patch/prep walls', title: 'Drywall / Tape', renovation_type: 'Full Kitchen Renovation', region: 'Ontario', labour: 0, plumbing: 0, electrical: 0, hvac: 0 },
];

describe('catalog scope pricing', () => {
  it('resolves the row for the quote renovation type and region', () => {
    const row = pickCatalogRow(rows, {
      name: 'supply dedicated line ',
      serviceType: 'Electrical',
      renovationType: 'Full Kitchen Renovation',
      region: 'Ontario',
    });
    expect(row?.service_number).toBe('10.10.736');
    expect(scopeFieldsFromCatalog(row)).toEqual({
      scope_labour_prices: { Labour: 0, Plumbing: 0, Electrical: 185, HVAC: 0 },
      assigned_scopes: ['Electrical'],
      service_number: '10.10.736',
    });
  });

  it('prefers the quote region over another region with the same service', () => {
    const row = pickCatalogRow(rows, {
      name: 'Install Gas Stove',
      serviceType: 'Appliances',
      renovationType: 'Full Kitchen Renovation',
      region: 'Ontario',
    });
    expect(row.region).toBe('Ontario');
  });

  it('still resolves when the stored service section no longer matches the catalog', () => {
    const row = pickCatalogRow(rows, {
      name: 'Supply dedicated line',
      serviceType: 'Labour',
      renovationType: 'Full Kitchen Renovation',
      region: 'Ontario',
    });
    expect(row?.service_number).toBe('10.10.736');
  });

  it('treats an unpriced catalog row as no scope pricing', () => {
    const row = pickCatalogRow(rows, {
      name: 'Patch/prep walls',
      serviceType: 'Drywall / Tape',
      renovationType: 'Full Kitchen Renovation',
      region: 'Ontario',
    });
    expect(row).not.toBeNull();
    expect(scopeFieldsFromCatalog(row)).toBeNull();
    expect(hasScopePricing({ Labour: 0, Plumbing: 0, Electrical: 0, HVAC: 0 })).toBe(false);
  });

  it('does not match a line from another renovation type', () => {
    const row = pickCatalogRow(rows, {
      name: 'Install Gas Stove',
      renovationType: '3PC Bathroom',
      region: 'Ontario',
    });
    expect(row).toBeNull();
  });
});