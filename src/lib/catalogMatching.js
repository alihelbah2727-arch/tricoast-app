/**
 * Shared rules for the Quote Builder catalog panel.
 *
 * Every catalog read is scoped to the quote's renovation type before anything
 * reaches the screen: the panel only ever asks the server for rows of that
 * renovation (plus universal rows), and every row it renders is re-checked here
 * so a stale page or a stored favorite can never slip another renovation type
 * into the quote.
 */
import { CONSTRUCTION_ORDER, adjustedUnitPrice, effectiveRenoType } from '@/lib/quoteUtils';
import { getPricingRegion } from '@/lib/regionUtils';

export const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

export const TRADE_FIELD = {
  Labour: 'labour',
  Plumbing: 'plumbing',
  Electrical: 'electrical',
  HVAC: 'hvac',
};

export const CATALOG_FIELDS = [
  'id',
  'service_number',
  'renovation_type',
  'title',
  'line_item',
  'description',
  'unit_price',
  'region',
  'labour',
  'plumbing',
  'electrical',
  'hvac',
  'labour_description',
  'plumbing_description',
  'electrical_description',
  'hvac_description',
  'title_fr',
  'line_item_fr',
  'description_fr',
  'labour_description_fr',
  'plumbing_description_fr',
  'electrical_description_fr',
  'hvac_description_fr',
];

const UNIVERSAL_RENO = ['All', '', null];
const QUEBEC_LIKE = /^(quebec|québec|qc|montreal|montréal|quebec city|québec city)$/i;

/** The catalog renovation a quote type maps to ("Home Renos" → Full Kitchen). */
export function renovationScope(renovationType) {
  if (!renovationType || renovationType === 'AFS Add-on') return '';
  return effectiveRenoType(renovationType);
}

/** A catalog row belongs to the quote's renovation type (or is universal). */
export function isCompatibleRenovation(catalogReno, renovationType) {
  const scope = renovationScope(renovationType);
  if (!scope) return false;
  if (!catalogReno || catalogReno === 'All') return true;
  return catalogReno === scope;
}

/** Server-side region clause for the quote's region (with Quebec → Ontario fallback). */
export function catalogRegionClause(quoteRegion) {
  const exact = String(quoteRegion || '').trim();
  if (!exact) return null;
  const pricing = getPricingRegion(exact);
  const titleCased = pricing
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
  const values = new Set([exact, titleCased, 'All', '', null]);
  if (QUEBEC_LIKE.test(exact)) values.add('Ontario');
  return { $in: [...values] };
}

export function escapeRegex(term) {
  return String(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Server-side query for one page of the catalog: renovation type, region, trade
 * and search term are all applied by the server, so the panel never downloads
 * the whole catalog.
 */
export function buildCatalogFilter({ renovationType, region, trade, term }) {
  const scope = renovationScope(renovationType);
  const filter = {};
  if (scope) filter.renovation_type = { $in: [scope, ...UNIVERSAL_RENO] };

  const regionClause = catalogRegionClause(region);
  if (regionClause) filter.region = regionClause;

  const tradeField = TRADE_FIELD[trade];
  if (tradeField) filter[tradeField] = { $gt: 0 };

  const query = String(term || '').trim();
  if (query) {
    const rx = { $regex: escapeRegex(query), $options: 'i' };
    filter.$or = [
      { line_item: rx },
      { title: rx },
      { description: rx },
      { line_item_fr: rx },
      { description_fr: rx },
      { service_number: { $regex: escapeRegex(query) } },
    ];
  }
  return filter;
}

/** The trade a catalog row is grouped under (first trade carrying a price). */
export function primaryTrade(service) {
  if (!service) return 'Custom';
  if ((service.plumbing || 0) > 0) return 'Plumbing';
  if ((service.electrical || 0) > 0) return 'Electrical';
  if ((service.hvac || 0) > 0) return 'HVAC';
  if ((service.labour || 0) > 0) return 'Labour';
  return 'Custom';
}

// The job's build sequence, keyed by trimmed/lower-cased section name so a
// catalog title that carries a stray space still lands in the right position.
const CONSTRUCTION_RANK = new Map();
CONSTRUCTION_ORDER.forEach((name, index) => {
  const key = String(name || '').trim().toLowerCase();
  if (key && !CONSTRUCTION_RANK.has(key)) CONSTRUCTION_RANK.set(key, index);
});

/**
 * Catalog rows in construction order — the same sequence the quote, scope and
 * contract documents use: by section (Demolition → Framing → Plumbing → …),
 * then by catalog service number inside that section.
 */
const sectionRank = (name) => {
  const key = String(name || '').trim().toLowerCase();
  const index = CONSTRUCTION_RANK.get(key);
  return index === undefined ? CONSTRUCTION_ORDER.length : index;
};

export function sortCatalogByConstructionOrder(rows = []) {
  const rank = (row) => sectionRank(row?.title || row?.service_type || primaryTrade(row) || '');
  return [...rows].sort((a, b) => {
    const bySection = rank(a) - rank(b);
    if (bySection !== 0) return bySection;
    return String(a?.service_number || '').localeCompare(
      String(b?.service_number || ''),
      undefined,
      { numeric: true },
    );
  });
}

/**
 * The catalog's service sections (a row's `title`) in the same build sequence,
 * so a filter dropdown reads in the job's order instead of alphabetically.
 */
export function sortSectionsByConstructionOrder(names = []) {
  return [...names].sort(
    (a, b) => sectionRank(a) - sectionRank(b) || String(a).localeCompare(String(b)),
  );
}

/**
 * Every identity a catalog row or a quote line can be matched by: the catalog
 * service number when there is one, and the line name + section as a fallback
 * so a line saved without a service number still matches its catalog row.
 */
export function catalogKeys(row) {
  if (!row) return [];
  const keys = [];
  const number = row.service_number ? String(row.service_number).trim() : '';
  if (number) keys.push(`n:${number}`);
  const name = String(row.line_item || row.line_item_name || '').trim().toLowerCase();
  if (name) {
    const title = String(row.title || row.service_type || '').trim().toLowerCase();
    keys.push(`l:${name}|${title}`);
  }
  return keys;
}

/** Every identity already on the quote — one lookup covers all of its lines. */
export function existingCatalogKeys(lines = []) {
  const set = new Set();
  lines.forEach((line) => catalogKeys(line).forEach((key) => set.add(key)));
  return set;
}

/** Stable identity of a catalog row across regions and across quote lines. */
export function catalogKey(row) {
  if (!row) return '';
  const number = row.service_number ? String(row.service_number).trim() : '';
  if (number) return `n:${number}`;
  const name = String(row.line_item || row.line_item_name || '').trim().toLowerCase();
  if (!name) return '';
  const title = String(row.title || row.service_type || '').trim().toLowerCase();
  return `l:${name}|${title}`;
}

function regionScore(catalogRegion, quoteRegion) {
  if (!catalogRegion || !quoteRegion) return 0;
  const value = String(catalogRegion).trim().toLowerCase();
  const quote = String(quoteRegion).trim().toLowerCase();
  const pricing = getPricingRegion(quoteRegion);
  if (value === quote) return 3;
  if (value === pricing) return 2;
  if (value === 'all') return 1;
  return 0;
}

/** One row per service, keeping the row priced for the quote's own region. */
export function dedupeCatalogRows(rows = [], quoteRegion = '') {
  const best = new Map();
  rows.forEach((row) => {
    const key = catalogKey(row);
    if (!key) return;
    const score = regionScore(row.region, quoteRegion);
    const current = best.get(key);
    if (!current || score > current.score) best.set(key, { row, score });
  });
  return [...best.values()].map((entry) => entry.row);
}

/** The quote line a catalog row becomes — same shape the builder already saves. */
export function buildLineFromCatalog(service, { quantity = 1, adjustmentPct = 0, quoteId = '', french = false } = {}) {
  const qty = Number(quantity) > 0 ? Number(quantity) : 1;
  const unitPrice = adjustedUnitPrice(service.unit_price || 0, adjustmentPct, service.renovation_type);
  const trade = primaryTrade(service);
  const category = service.title || trade;
  const orderIndex = CONSTRUCTION_ORDER.indexOf(category);
  // A Quebec quote takes the reviewed French wording for the descriptions; the
  // line item name stays English so catalog, dependency and scope matching keep
  // resolving on the same values in every region.
  const wording = (field) => {
    const reviewed = french ? String(service[`${field}_fr`] || '').trim() : '';
    return reviewed || service[field] || '';
  };
  return {
    category,
    service_type: category,
    line_item_name: service.line_item || '',
    description: wording('description'),
    labour_description: wording('labour_description'),
    plumbing_description: wording('plumbing_description'),
    electrical_description: wording('electrical_description'),
    hvac_description: wording('hvac_description'),
    contractor_notes: '',
    quantity: qty,
    unit_price: unitPrice,
    total_price: unitPrice * qty,
    is_custom: false,
    is_optional: false,
    approval_status: 'N/A',
    sort_order: orderIndex === -1 ? 0 : orderIndex + 1,
    service_number: service.service_number ? String(service.service_number) : '',
    scope_labour_prices: {
      Labour: service.labour || 0,
      Plumbing: service.plumbing || 0,
      Electrical: service.electrical || 0,
      HVAC: service.hvac || 0,
    },
    quote_id: quoteId,
  };
}

/**
 * The existing quote line this catalog row would duplicate, or null. A line
 * matches on its catalog service number, or on its line name + section when the
 * line carries no number; a line already assigned to trade scopes is still the
 * same service on the same quote, so it counts too — the catalog can never add
 * a second copy of a service the quote already has.
 */
export function findDuplicateLine(lines = [], service) {
  const keys = catalogKeys(service);
  if (keys.length === 0) return null;
  return (
    lines.find((line) => {
      if (!line) return false;
      return catalogKeys(line).some((key) => keys.includes(key));
    }) || null
  );
}