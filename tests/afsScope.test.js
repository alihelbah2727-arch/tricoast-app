import { describe, it, expect } from 'vitest';
import { scopeDocServices, scopeDocMaterials, isAfsMaterialChange } from '@/lib/afsScope';
import { buildGeneralLabourScopeHtml } from '@/lib/buildGeneralLabourScope';

const quote = { customer_name: 'Test', quote_number: 'TC-1', renovation_type: 'AFS Add-on', tax_rate: 13 };

const materialChange = {
  id: 'm1', category: 'AFS Adjustment', service_type: 'AFS Adjustment',
  line_item_name: 'Added after signing — ZZ TEST MATERIAL CHANGE',
  description: 'Added after signing — ZZ TEST MATERIAL CHANGE', quantity: 1, unit_price: 300,
};
const serviceChange = {
  id: 's1', category: 'AFS Service Adjustment', service_type: 'AFS Service Adjustment',
  line_item_name: 'Added service — ZZ TEST SERVICE CHANGE',
  description: 'Added service — ZZ TEST SERVICE CHANGE', quantity: 1, unit_price: 300,
};
const archiveMaterial = { id: 'a1', material: 'ZZ TEST ARCHIVED MATERIAL', source: 'AFS Archive', unit_price: 300, quantity: 1 };

describe('AFS scope documents', () => {
  it('identifies AFS material changes', () => {
    expect(isAfsMaterialChange(materialChange)).toBe(true);
    expect(isAfsMaterialChange(serviceChange)).toBe(false);
  });

  it('keeps service changes and drops material changes', () => {
    expect(scopeDocServices([materialChange, serviceChange]).map(s => s.id)).toEqual(['s1']);
    expect(scopeDocMaterials([archiveMaterial, { id: 'm2', material: 'Normal', unit_price: 1 }]).map(m => m.id)).toEqual(['m2']);
  });

  it('builds the scope of work document with services only', () => {
    const html = buildGeneralLabourScopeHtml(quote, [materialChange, serviceChange], [archiveMaterial]);
    expect(html).toContain('ZZ TEST SERVICE CHANGE');
    expect(html).not.toContain('ZZ TEST MATERIAL CHANGE');
    expect(html).not.toContain('ZZ TEST ARCHIVED MATERIAL');
  });
});