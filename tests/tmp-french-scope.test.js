import { describe, it, expect, beforeAll } from 'vitest';
import { labelFr } from '@/lib/i18n/labelTable';
import { scopeDocServices } from '@/lib/afsScope';

let buildFrenchData, collectQuoteStrings;

beforeAll(async () => {
  globalThis.window = { location: { href: 'http://localhost/', search: '', pathname: '/' }, localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } };
  globalThis.localStorage = globalThis.window.localStorage;
  const mod = await import('@/lib/quoteFrench');
  buildFrenchData = mod.buildFrenchData;
  collectQuoteStrings = mod.collectQuoteStrings;
});

const services = [
  { id: '1', service_type: 'Demolition (3PC)', category: 'Demolition (3PC)', line_item_name: 'Remove tub', description: '- Remove tub', source_quote_id: null },
  { id: '2', service_type: 'Tub / Shower Area', category: 'Tub / Shower Area', line_item_name: 'Install base', description: '', source_quote_id: null },
  { id: '3', service_type: 'AFS Adjustment', category: 'AFS Adjustment', line_item_name: 'Material change', description: '', source_quote_id: null },
];

describe('french scope data', () => {
  it('translates section headings from the reviewed table', () => {
    expect(labelFr('Demolition (3PC)')).toBe('Démolition (3 pièces)');
    expect(labelFr('Tub / Shower Area')).toBe('Zone baignoire / douche');
    expect(labelFr('Flooring and Wall Install')).toBe('Pose de plancher et de mur');
  });

  it('keeps english keys for structure while translating what is shown', () => {
    const fr = buildFrenchData({ quote: { renovation_type: 'Bathroom' }, services }, { 'Remove tub': 'Retirer la baignoire' }, { 'Install base': 'Installer la base' });
    const [a, b, c] = fr.services;
    expect(a.service_type).toBe('Démolition (3 pièces)');
    expect(a.service_type_en).toBe('Demolition (3PC)');
    expect(a.line_item_name).toBe('Retirer la baignoire');
    expect(a.line_item_name_en).toBe('Remove tub');
    expect(b.service_type).toBe('Zone baignoire / douche');
    expect(b.line_item_name).toBe('Installer la base');
    expect(c.service_type_en).toBe('AFS Adjustment');
    expect(scopeDocServices(fr.services).map(s => s.id)).toEqual(['1', '2']);
  });

  it('sends headings and line items to the translator', () => {
    const strings = collectQuoteStrings({ quote: { renovation_type: 'Bathroom' }, services });
    expect(strings).toContain('Demolition (3PC)');
    expect(strings).toContain('Remove tub');
  });
});
