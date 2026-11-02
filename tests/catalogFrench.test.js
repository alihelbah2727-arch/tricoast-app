import { describe, it, expect } from 'vitest';
import { buildCatalogFrenchMap, localizeServicesFr, isFrenchQuote } from '@/lib/catalogFrench';

const catalog = [
  {
    service_number: '10.10.11',
    line_item: 'Demolition and disposal',
    line_item_fr: 'Démolition et disposition',
    title: 'Demolition',
    title_fr: 'Démolition',
    description: 'Remove the existing tub and tile',
    description_fr: "Retirer la baignoire et la céramique existantes",
    plumbing_description: 'Rough-in for the new drain',
    plumbing_description_fr: 'Raccordement pour le nouveau drain',
  },
  {
    // Reviewed French not filled in yet — these lines must stay untouched.
    service_number: '10.10.12',
    line_item: 'Rough plumbing',
    title: 'Plumbing',
    description: 'Supply and install rough plumbing',
  },
];

const lineItems = [
  {
    id: 's1',
    service_number: '10.10.11',
    service_type: 'Demolition',
    category: 'Demolition',
    line_item_name: 'Demolition and disposal',
    description: 'Remove the existing tub and tile',
    plumbing_description: 'Rough-in for the new drain',
  },
  {
    id: 's2',
    service_number: '10.10.12',
    service_type: 'Plumbing',
    line_item_name: 'Rough plumbing',
    description: 'Supply and install rough plumbing',
  },
  {
    id: 's3',
    service_type: 'Plumbing',
    line_item_name: 'Custom line item',
    description: 'Something the catalog does not carry',
  },
];

describe('catalogFrench', () => {
  it('maps every reviewed French catalog field to its English text', () => {
    const map = buildCatalogFrenchMap(catalog);
    expect(map['Demolition and disposal']).toBe('Démolition et disposition');
    expect(map['Demolition']).toBe('Démolition');
    expect(map['Remove the existing tub and tile']).toBe('Retirer la baignoire et la céramique existantes');
    expect(map['Rough-in for the new drain']).toBe('Raccordement pour le nouveau drain');
    // No reviewed French → no entry at all.
    expect(map['Rough plumbing']).toBeUndefined();
  });

  it('prints the reviewed French wording and keeps the English originals', () => {
    const fr = localizeServicesFr(lineItems, buildCatalogFrenchMap(catalog));
    const demolition = fr[0];

    expect(demolition.line_item_name).toBe('Démolition et disposition');
    expect(demolition.service_type).toBe('Démolition');
    expect(demolition.description).toBe('Retirer la baignoire et la céramique existantes');
    expect(demolition.plumbing_description).toBe('Raccordement pour le nouveau drain');

    // Grouping / ordering / filtering still see the language-independent values.
    expect(demolition.line_item_name_en).toBe('Demolition and disposal');
    expect(demolition.service_type_en).toBe('Demolition');
    expect(demolition.category_en).toBe('Demolition');
  });

  it('leaves wording without reviewed French untouched', () => {
    const fr = localizeServicesFr(lineItems, buildCatalogFrenchMap(catalog));
    expect(fr[1].line_item_name).toBe('Rough plumbing');
    expect(fr[1].description).toBe('Supply and install rough plumbing');
    expect(fr[2].line_item_name).toBe('Custom line item');
  });

  it('never mutates the incoming line items', () => {
    localizeServicesFr(lineItems, buildCatalogFrenchMap(catalog));
    expect(lineItems[0].line_item_name).toBe('Demolition and disposal');
    expect(lineItems[0].line_item_name_en).toBeUndefined();
  });

  it('knows which quotes are produced in French', () => {
    expect(isFrenchQuote({ region: 'Quebec' })).toBe(true);
    expect(isFrenchQuote({ region: 'québec' })).toBe(true);
    expect(isFrenchQuote({ region: 'Montreal' })).toBe(true);
    expect(isFrenchQuote({ region: 'Ontario', customer_language: 'fr' })).toBe(true);
    expect(isFrenchQuote({ region: 'Ontario', customer_language: 'en' })).toBe(false);
    expect(isFrenchQuote({})).toBe(false);
  });
});