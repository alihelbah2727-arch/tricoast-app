// Helpers for moving quote templates in and out as files.
// A template file is JSON: one template object, an array of them, or { templates: [...] }.

export const TEMPLATE_RENO_TYPES = [
  '3PC Bathroom',
  '4 Piece Bathroom',
  'Powder Room',
  'Basement Bath New Build',
  'Full Kitchen Renovation',
  'Miscellaneous Fees',
  'Tub to Shower Conversion',
  'Tile Install',
];

const num = (value, fallback = 0) => {
  const parsed = typeof value === 'number' ? value : parseFloat(String(value ?? '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : fallback;
};

const text = (value) => (value === undefined || value === null ? '' : String(value).trim());

function normalizeServiceLines(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((line) => line && (text(line.line_item_name) || text(line.service_type) || text(line.category)))
    .map((line) => ({
      category: text(line.category),
      service_type: text(line.service_type) || text(line.category),
      line_item_name: text(line.line_item_name) || text(line.service_type) || text(line.category),
      description: text(line.description),
      unit_price: num(line.unit_price),
      quantity: num(line.quantity, 1),
      is_optional: !!line.is_optional,
      service_number: text(line.service_number),
      assigned_scopes: Array.isArray(line.assigned_scopes)
        ? line.assigned_scopes.filter((scope) => text(scope))
        : [],
      scope_labour_prices: line.scope_labour_prices && typeof line.scope_labour_prices === 'object'
        ? line.scope_labour_prices
        : {},
    }));
}

function normalizeMaterialLines(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((line) => line && (text(line.material) || text(line.sku)))
    .map((line) => ({
      material: text(line.material) || text(line.sku),
      sku: text(line.sku),
      unit_price: num(line.unit_price),
      quantity: num(line.quantity, 1),
      source: text(line.source),
      description: text(line.description),
    }));
}

// Reads the JSON text of one uploaded file into the raw template objects it holds.
export function parseTemplateFileText(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Not a valid JSON file');
  }
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.templates)) return parsed.templates;
  if (parsed && typeof parsed === 'object') return [parsed];
  throw new Error('No template found in this file');
}

// Turns one raw template object into a QuoteTemplate payload, or explains why it can't be.
export function normalizeTemplateRecord(raw, { fallbackRenovationType } = {}) {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'Not a template' };

  const name = text(raw.name);
  if (!name) return { ok: false, error: 'Missing template name' };

  const renovationType = TEMPLATE_RENO_TYPES.includes(raw.renovation_type)
    ? raw.renovation_type
    : (TEMPLATE_RENO_TYPES.includes(fallbackRenovationType) ? fallbackRenovationType : null);
  if (!renovationType) return { ok: false, error: 'Missing renovation type' };

  const serviceLines = normalizeServiceLines(raw.service_lines);
  const materialLines = normalizeMaterialLines(raw.material_lines);
  if (serviceLines.length === 0 && materialLines.length === 0) {
    return { ok: false, error: 'No service or material lines' };
  }

  return {
    ok: true,
    template: {
      name,
      renovation_type: renovationType,
      description: text(raw.description),
      service_lines: serviceLines,
      material_lines: materialLines,
      management_fee_enabled: !!raw.management_fee_enabled,
      materials_markup_pct: num(raw.materials_markup_pct),
      is_global: !!raw.is_global,
    },
  };
}

// Downloads a saved template as a template file, so it can be reused or shared.
export function downloadTemplateFile(template) {
  const payload = {
    name: template.name,
    renovation_type: template.renovation_type,
    description: template.description || '',
    service_lines: template.service_lines || [],
    material_lines: template.material_lines || [],
    management_fee_enabled: !!template.management_fee_enabled,
    materials_markup_pct: template.materials_markup_pct || 0,
    is_global: !!template.is_global,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${(template.name || 'quote-template').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}