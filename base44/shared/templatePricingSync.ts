/**
 * Keeps saved quote templates on the live service catalog pricing.
 *
 * A template used to freeze whatever unit price and trade scope prices its
 * source quote happened to hold, so a catalog price change never reached the
 * templates that were already saved. These helpers match each template service
 * line to its catalog row and return the line with the catalog's current unit
 * price, trade scope prices and trade assignments.
 *
 * Only pricing fields move. The line's section, description, quantity, optional
 * flag and the template's material lines are left exactly as saved.
 *
 * A template stores no region, so a service that is priced per region can hold
 * several catalog prices. Each pricing field is then settled on its own: a field
 * every regional row agrees on is synced, a field they disagree on keeps the
 * template's stored value, and a trade list is only rewritten when every trade
 * price is settled.
 */

export const TRADE_FIELDS: [string, string][] = [
  ['Labour', 'labour'],
  ['Plumbing', 'plumbing'],
  ['Electrical', 'electrical'],
  ['HVAC', 'hvac'],
];

const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const key = (value: unknown): string => String(value ?? '').trim().toLowerCase();

// "Home Renos" is the general type that ties to Full Kitchen Renovation pricing.
const effectiveReno = (renovationType: unknown): string => {
  const value = String(renovationType ?? '');
  return key(value) === 'home renos' ? 'Full Kitchen Renovation' : value;
};

const renoCompatible = (catalogReno: unknown, templateReno: unknown): boolean => {
  if (!catalogReno || key(catalogReno) === 'all') return true;
  if (!templateReno) return true;
  return key(catalogReno) === key(effectiveReno(templateReno));
};

/** Every identity a catalog row or a template line can be matched by. */
const identityKeys = (row: any): string[] => {
  const keys: string[] = [];
  const number = String(row?.service_number ?? '').trim();
  if (number) keys.push(`n:${number.toLowerCase()}`);
  const name = key(row?.line_item ?? row?.line_item_name);
  if (name) keys.push(`l:${name}|${key(row?.title ?? row?.service_type)}`);
  return keys;
};

export function buildCatalogIndex(rows: any[] = []): Map<string, any[]> {
  const index = new Map<string, any[]>();
  for (const row of rows || []) {
    for (const k of identityKeys(row)) {
      if (!index.has(k)) index.set(k, []);
      index.get(k)!.push(row);
    }
  }
  return index;
}

/** The single value every row agrees on, or null when they differ. */
const consensus = (values: number[]): number | null =>
  new Set(values).size === 1 ? values[0] : null;

export interface CatalogPricing {
  unit_price: number | null;
  trades: Record<string, number | null>;
  /** True when every trade price is settled, so the trade list can be rebuilt. */
  tradesSettled: boolean;
  service_number: string;
}

/** The live catalog pricing a template line can take, field by field. */
export function resolveCatalogPricing(
  line: any,
  templateReno: unknown,
  index: Map<string, any[]>,
): CatalogPricing | null {
  const seen = new Set<any>();
  const candidates: any[] = [];
  for (const k of identityKeys(line)) {
    for (const row of index.get(k) || []) {
      if (seen.has(row)) continue;
      seen.add(row);
      if (renoCompatible(row.renovation_type, templateReno)) candidates.push(row);
    }
  }
  if (!candidates.length) return null;

  const trades: Record<string, number | null> = {};
  for (const [trade, field] of TRADE_FIELDS) {
    trades[trade] = consensus(candidates.map((row) => num(row[field])));
  }
  const numbers = new Set(candidates.map((row) => String(row.service_number ?? '').trim()));

  return {
    unit_price: consensus(candidates.map((row) => num(row.unit_price))),
    trades,
    tradesSettled: TRADE_FIELDS.every(([trade]) => trades[trade] !== null),
    service_number: numbers.size === 1 ? [...numbers][0] : '',
  };
}

export interface TemplateSyncResult {
  service_lines: any[];
  changed: number;
  partial: number;
}

/** The template's service lines, re-priced from the live catalog. */
export function syncTemplateServiceLines(template: any, index: Map<string, any[]>): TemplateSyncResult {
  const lines = Array.isArray(template?.service_lines) ? template.service_lines : [];
  let changed = 0;
  let partial = 0;

  const service_lines = lines.map((line: any) => {
    const pricing = resolveCatalogPricing(line, template?.renovation_type, index);
    if (!pricing) return line;

    const updated = { ...line };
    let touched = false;

    if (pricing.unit_price !== null && pricing.unit_price > 0 && pricing.unit_price !== num(line.unit_price)) {
      updated.unit_price = pricing.unit_price;
      touched = true;
    }

    // A trade whose price every regional row agrees on is synced; a trade they
    // disagree on keeps the price the template already carries.
    const currentPrices = line.scope_labour_prices || {};
    const nextPrices: Record<string, number> = { ...currentPrices };
    for (const [trade] of TRADE_FIELDS) {
      const value = pricing.trades[trade];
      if (value === null) continue;
      if (num(currentPrices[trade]) !== value) {
        nextPrices[trade] = value;
        touched = true;
      }
    }
    if (touched && Object.keys(nextPrices).length) {
      const pricesMoved = TRADE_FIELDS.some(([trade]) => num(nextPrices[trade]) !== num(currentPrices[trade]));
      if (pricesMoved) updated.scope_labour_prices = nextPrices;
    }

    // The trade list is only rebuilt from a fully settled price set, so a
    // partially priced catalog can never drop a trade the template relies on.
    if (pricing.tradesSettled) {
      const trades = TRADE_FIELDS.filter(([trade]) => (pricing.trades[trade] || 0) > 0).map(([trade]) => trade);
      if (trades.length) {
        const currentScopes = [...(line.assigned_scopes || [])].sort().join('|');
        const nextScopes = [...trades].sort().join('|');
        if (currentScopes !== nextScopes) {
          updated.assigned_scopes = trades;
          touched = true;
        }
      }
    } else {
      partial += 1;
    }

    if (pricing.service_number && !String(line.service_number ?? '').trim()) {
      updated.service_number = pricing.service_number;
      touched = true;
    }

    if (!touched) return line;
    changed += 1;
    return updated;
  });

  return { service_lines, changed, partial };
}