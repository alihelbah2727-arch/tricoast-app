// Reviewed French wording for service line items lives on the Services catalog
// (line_item_fr / title_fr / description_fr / …_description_fr). A quote assigned
// to Quebec, or marked French, must produce its customer documents with that
// wording instead of the English text copied onto its line items when the quote
// was built.
//
// The English originals are kept on the French copies in `<field>_en`, because
// the scope / contract builders group, order, filter (AFS adjustments, minimum
// labour fee) and suppress descriptions on language-independent catalog values.
//
// Mirror of src/lib/catalogFrench.js — keep the two in sync.
import { isQuebec } from './quebecContract.ts';

export const CATALOG_FRENCH_PAIRS: Array<[string, string]> = [
  ['line_item', 'line_item_fr'],
  ['title', 'title_fr'],
  ['description', 'description_fr'],
  ['labour_description', 'labour_description_fr'],
  ['plumbing_description', 'plumbing_description_fr'],
  ['electrical_description', 'electrical_description_fr'],
  ['hvac_description', 'hvac_description_fr'],
];

const key = (value: any): string => String(value ?? '').trim();

/** Flat English → French lookup built from every reviewed catalog field. */
export function buildCatalogFrenchMap(rows: any[] = []): Record<string, string> {
  const map: Record<string, string> = {};
  (rows || []).forEach((row) => {
    if (!row) return;
    CATALOG_FRENCH_PAIRS.forEach(([enField, frField]) => {
      const english = key(row[enField]);
      const french = key(row[frField]);
      if (english && french) map[english] = row[frField];
    });
  });
  return map;
}

/** Whether this quote's documents are produced in French. */
export function isFrenchQuote(quote: any): boolean {
  return String(quote?.customer_language ?? '').toLowerCase() === 'fr' || isQuebec(quote?.region);
}

/**
 * French copies of the service line items. Anything the catalog has no reviewed
 * French for stays exactly as it is, so non-catalog wording is never mangled.
 */
export function localizeServicesFr(services: any[] = [], map: Record<string, string> = {}): any[] {
  const french = (value: any) => {
    const k = key(value);
    return k && map[k] ? map[k] : value;
  };
  return (services || []).map((s) => ({
    ...s,
    line_item_name: french(s.line_item_name),
    service_type: french(s.service_type),
    category: french(s.category),
    description: french(s.description),
    labour_description: french(s.labour_description),
    plumbing_description: french(s.plumbing_description),
    electrical_description: french(s.electrical_description),
    hvac_description: french(s.hvac_description),
    // English originals — documents group, order and filter on these.
    line_item_name_en: s.line_item_name_en || s.line_item_name,
    service_type_en: s.service_type_en || s.service_type,
    category_en: s.category_en || s.category,
  }));
}

/** Reviewed French catalog wording for these line items, keyed by English text. */
export async function loadCatalogFrenchMap(base44: any, services: any[] = []): Promise<Record<string, string>> {
  const numbers = [...new Set((services || []).map((s) => s?.service_number).filter(Boolean))];
  const names = [...new Set((services || []).map((s) => s?.line_item_name_en || s?.line_item_name).filter(Boolean))];
  if (numbers.length === 0 && names.length === 0) return {};
  const rows = await base44.asServiceRole.entities.Services.filter({
    $or: [
      { service_number: { $in: numbers } },
      { line_item: { $in: names } },
    ],
  });
  return buildCatalogFrenchMap(Array.isArray(rows) ? rows : (rows?.items || []));
}

/**
 * The line items a customer document should print: the reviewed French copies
 * for a Quebec / French quote, untouched for every other quote.
 */
export async function localizeQuoteServicesFr(base44: any, quote: any, services: any[] = []): Promise<any[]> {
  if (!isFrenchQuote(quote) || !Array.isArray(services) || services.length === 0) return services;
  const map = await loadCatalogFrenchMap(base44, services);
  return localizeServicesFr(services, map);
}