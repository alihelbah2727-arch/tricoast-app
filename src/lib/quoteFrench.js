import { base44 } from '@/api/base44Client';
import { labelFr, hasLabelFr } from '@/lib/i18n/labelTable';

// Static UI labels shown in the quote preview + scope-of-work + contract docs.
// Translating these lets the French toggle cover chrome, not just dynamic content.
export const QUOTE_LABELS = [
  'QUOTATION',
  'Customer',
  'Consultant',
  'SCOPE OF WORK',
  'Scope of Work',
  'Allowances',
  'Material Allowances',
  'Material',
  'Description',
  'Price / Allowance',
  'Quote Totals',
  'Services Subtotal',
  'Materials Subtotal',
  'Management Fee (25%)',
  '25% Management Fee',
  'Subtotal (pre-tax)',
  'TOTAL (incl. HST)',
  'Notes',
  'After Sold Notes',
  'Optional Line Items',
  'Project Monthly Loan Estimate',
  'Merged From',
  'Combined Total',
  'Combined Total (incl. tax)',
  'Job Breakdown',
  'Store',
  'District',
  'Unit Price',
  'Allowance',
  'Prices valid for 30 days',
  "Prices are valid for 30 days from the quote date.",
];

// Collect every unique translatable string from the quote preview payload.
export const collectQuoteStrings = ({ quote, services = [], materials = [], sourceQuotes = [], mergedRenoLabel = '' }) => {
  const set = new Set();
  const add = (s) => { const v = (s ?? '').toString().trim(); if (v) set.add(v); };
  QUOTE_LABELS.forEach(add);
  add(mergedRenoLabel);
  add(quote?.renovation_type);
  add(quote?.notes);
  add(quote?.after_sold_notes);
  add(quote?.optional_line_items);
  (sourceQuotes || []).forEach((sq) => add(sq?.renovation_type));
  services.forEach((s) => {
    // Section headings (service_type / category) and the line item itself are
    // translated too, so the scope sections read in French. The French copies
    // keep the English originals in service_type_en / category_en /
    // line_item_name_en, so grouping, ordering and the AFS / minimum-fee
    // filters keep keying on the language-independent catalog values.
    add(s.service_type);
    add(s.category);
    add(s.line_item_name);
    add(s.description);
    add(s.labour_description);
    add(s.plumbing_description);
    add(s.electrical_description);
    add(s.hvac_description);
  });
  materials.forEach((m) => { add(m.material); add(m.description); });
  return [...set];
};

// One-shot LLM translation of all strings → { source: french } map.
export const translateQuoteToFrench = async (payload) => {
  const strings = collectQuoteStrings(payload);
  if (strings.length === 0) return {};
  const properties = Object.fromEntries(strings.map((s) => [s, { type: 'string' }]));
  const res = await base44.integrations.Core.InvokeLLM({
    prompt:
      'Translate the following renovation quote strings from English to Canadian French (Quebec French). ' +
      'Preserve construction/renovation terminology, product names, and proper nouns. ' +
      'Return ONLY a JSON object mapping each input string to its French translation. ' +
      `Input: ${JSON.stringify(strings)}`,
    response_json_schema: { type: 'object', properties, required: strings },
  });
  let parsed = res;
  if (typeof res === 'string') {
    try { parsed = JSON.parse(res); } catch { parsed = {}; }
  }
  const map = {};
  strings.forEach((s) => {
    if (parsed && typeof parsed[s] === 'string' && parsed[s].trim()) map[s] = parsed[s];
  });
  return map;
};

// Build French-translated copies of the data objects (fallback to original when no translation).
// Structural keys (line_item_name, service_type, category, service_number) are left untouched.
export const buildFrenchData = ({ quote, services = [], materials = [], sourceQuotes = [], mergedRenoLabel = '' }, fr = {}, catalogFr = {}) => {
  const t = (s) => {
    const v = s == null ? s : String(s);
    return v != null && fr[v.trim()] ? fr[v.trim()] : s;
  };
  // The Services catalog already stores reviewed French names (line_item_fr /
  // title_fr). Those win over the machine translation for the same English text.
  const catalog = (s) => (s == null ? undefined : catalogFr[String(s).trim()]);
  // Section headings are catalog trade names with reviewed French wording, so
  // they resolve from the label table first (no network, always consistent) and
  // only fall back to the translated map for an unusual section name.
  const trade = (s) => {
    if (s == null) return s;
    const v = String(s);
    return hasLabelFr(v) ? labelFr(v) : (catalog(v) || fr[v.trim()] || s);
  };
  // Line item names: reviewed catalog French first, machine translation second.
  const itemName = (s) => catalog(s) || t(s);
  const frQuote = quote
    ? {
        ...quote,
        renovation_type: t(quote.renovation_type),
        notes: t(quote.notes),
        after_sold_notes: t(quote.after_sold_notes),
        optional_line_items: t(quote.optional_line_items),
      }
    : quote;
  const frServices = services.map((s) => ({
    ...s,
    service_type: trade(s.service_type),
    category: trade(s.category),
    line_item_name: itemName(s.line_item_name),
    // English originals — the documents group, order and filter on these.
    service_type_en: s.service_type,
    category_en: s.category,
    line_item_name_en: s.line_item_name,
    // Descriptions carry reviewed catalog French too — the machine translation
    // only covers wording the catalog has no French for.
    description: catalog(s.description) || t(s.description),
    labour_description: catalog(s.labour_description) || t(s.labour_description),
    plumbing_description: catalog(s.plumbing_description) || t(s.plumbing_description),
    electrical_description: catalog(s.electrical_description) || t(s.electrical_description),
    hvac_description: catalog(s.hvac_description) || t(s.hvac_description),
  }));
  const frMaterials = materials.map((m) => ({
    ...m,
    material: t(m.material),
    description: t(m.description),
  }));
  const frSourceQuotes = (sourceQuotes || []).map((sq) => ({
    ...sq,
    renovation_type: t(sq.renovation_type),
  }));
  return {
    quote: frQuote,
    services: frServices,
    materials: frMaterials,
    sourceQuotes: frSourceQuotes,
    mergedRenoLabel: t(mergedRenoLabel),
  };
};