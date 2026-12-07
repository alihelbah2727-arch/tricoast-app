/**
 * Quote template lines → quote lines.
 *
 * A saved template only ever carried a unit price per service, so a loaded line
 * arrived with no trade scope prices and silently dropped out of every trade
 * scope document. Every service is now checked against the service catalog as it
 * lands on the quote — for the quote's renovation type and region — and takes the
 * catalog's scope prices, trades and service number when the template did not
 * store them itself.
 */
import { adjustedUnitPrice } from '@/lib/quoteUtils';
import { fetchCompleteRecords } from '@/lib/kpiFetch';
import { catalogRegionClause, CATALOG_FIELDS } from '@/lib/catalogMatching';
import {
  pickCatalogRow,
  scopeFieldsFromCatalog,
  hasScopePricing,
} from '@/lib/catalogScopePricing';

/** The catalog rows behind a set of line names, for the quote's region. */
export async function fetchCatalogRowsForLines(names = [], { region = '' } = {}) {
  const wanted = [...new Set((names || []).map((name) => String(name || '').trim()).filter(Boolean))];
  if (!wanted.length) return [];
  const filter = { line_item: { $in: wanted } };
  const regionClause = catalogRegionClause(region);
  if (regionClause) filter.region = regionClause;
  return fetchCompleteRecords('Services', filter, { fields: CATALOG_FIELDS });
}

export async function buildTemplateServiceLines(template, { quote = {}, adjustmentPct = 0, sectionId = '', sectionLabel = '' } = {}) {
  const stamp = Date.now();
  const lines = template.service_lines || [];
  const catalogRows = await fetchCatalogRowsForLines(
    lines.map((line) => line.line_item_name),
    { region: quote.region },
  ).catch(() => []);

  return lines.map((line, idx) => {
    const adjustedPrice = Math.round(adjustedUnitPrice(line.unit_price ?? 0, adjustmentPct, template.renovation_type) * 100) / 100;
    const quantity = line.quantity ?? 1;
    const fromCatalog = scopeFieldsFromCatalog(pickCatalogRow(catalogRows, {
      name: line.line_item_name,
      serviceType: line.service_type || line.category,
      renovationType: template.renovation_type || quote.renovation_type,
      region: quote.region,
    }));
    return {
      ...line,
      _key: `template-${stamp}-${idx}`,
      // A template only ever lands in the section the consultant is working in.
      section_id: sectionId,
      section_name: sectionLabel,
      category: line.category || 'Custom',
      service_type: line.service_type || line.category || 'Custom',
      is_optional: line.is_optional ?? false,
      unit_price: adjustedPrice,
      quantity,
      total_price: adjustedPrice * quantity,
      // The template's own scope prices win when it stored them; otherwise the
      // catalog's prices and trades fill the line in.
      scope_labour_prices: hasScopePricing(line.scope_labour_prices)
        ? line.scope_labour_prices
        : (fromCatalog?.scope_labour_prices || { Labour: 0, Plumbing: 0, Electrical: 0, HVAC: 0 }),
      assigned_scopes: line.assigned_scopes?.length > 0 ? line.assigned_scopes : (fromCatalog?.assigned_scopes || []),
      service_number: line.service_number || fromCatalog?.service_number || '',
    };
  });
}

export function buildTemplateMaterialLines(template, { sectionId = '', sectionLabel = '' } = {}) {
  const stamp = Date.now();
  return (template.material_lines || []).map((line, idx) => ({
    ...line,
    _key: `template-${stamp}-m${idx}`,
    section_id: sectionId,
    section_name: sectionLabel,
    source: line.source || 'Stock',
    unit_price: line.unit_price ?? 0,
    quantity: line.quantity ?? 1,
    material_allowance: line.material_allowance ?? 0,
  }));
}