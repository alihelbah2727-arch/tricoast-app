// Reviewed French wording for service line items lives on the Services catalog
// (line_item_fr / title_fr / description_fr / …_description_fr). A quote assigned
// to Quebec, or marked French, must show that reviewed wording instead of the
// English text copied onto its line items when the quote was built.
//
// The English originals are kept on the French copies in `<field>_en`, because
// the scope / contract builders group, order, filter (AFS adjustments, minimum
// labour fee) and suppress descriptions on language-independent catalog values.
//
// Mirror of base44/shared/catalogFrench.ts — keep the two in sync.
import { isQuebec } from '@/lib/quebecContract';

export const CATALOG_FRENCH_PAIRS = [
  ['line_item', 'line_item_fr'],
  ['title', 'title_fr'],
  ['description', 'description_fr'],
  ['labour_description', 'labour_description_fr'],
  ['plumbing_description', 'plumbing_description_fr'],
  ['electrical_description', 'electrical_description_fr'],
  ['hvac_description', 'hvac_description_fr'],
];

const key = (value) => String(value ?? '').trim();

/** Flat English → French lookup built from every reviewed catalog field. */
export function buildCatalogFrenchMap(rows = []) {
  const map = {};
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
export function isFrenchQuote(quote) {
  return String(quote?.customer_language ?? '').toLowerCase() === 'fr' || isQuebec(quote?.region);
}

/**
 * French wording for the Quote Builder's own copy of a quote's service lines.
 *
 * Only the descriptive text is replaced: the line item name and the service
 * number stay exactly as stored, because the builder matches catalog entries,
 * dependencies and scope pricing on those language-independent values. Text a
 * rep has edited no longer matches a catalog entry, so it has no reviewed
 * French and is kept as written.
 */
export function localizeServiceDescriptionsFr(services = [], map = {}) {
  const fields = [
    'description',
    'labour_description',
    'plumbing_description',
    'electrical_description',
    'hvac_description',
  ];
  const rows = services || [];
  const out = rows.map((row) => {
    if (!row) return row;
    let changed = false;
    const next = { ...row };
    fields.forEach((field) => {
      const english = key(row[field]);
      const french = english ? map[english] : '';
      if (french && french !== row[field]) {
        next[field] = french;
        changed = true;
      }
    });
    return changed ? next : row;
  });
  return out.some((row, i) => row !== rows[i]) ? out : services;
}

/**
 * French copies of the service line items. Anything the catalog has no reviewed
 * French for stays exactly as it is, so non-catalog wording is never mangled.
 */
export function localizeServicesFr(services = [], map = {}) {
  const french = (value) => {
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