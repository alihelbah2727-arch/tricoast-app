import { base44 } from '@/api/base44Client';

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
    // Do NOT translate line_item_name / service_type / category — they drive
    // grouping keys and dependency matching. Only the descriptive text.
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
export const buildFrenchData = ({ quote, services = [], materials = [], sourceQuotes = [], mergedRenoLabel = '' }, fr = {}) => {
  const t = (s) => {
    const v = s == null ? s : String(s);
    return v != null && fr[v.trim()] ? fr[v.trim()] : s;
  };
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
    description: t(s.description),
    labour_description: t(s.labour_description),
    plumbing_description: t(s.plumbing_description),
    electrical_description: t(s.electrical_description),
    hvac_description: t(s.hvac_description),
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