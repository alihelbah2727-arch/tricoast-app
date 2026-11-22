/**
 * Returns extra CC recipients who should receive a copy of a lead-assignment
 * notification for the given assigned rep. Lets a second person stay informed
 * when a particular rep receives a lead, without changing the rep's own
 * notification.
 *
 * Two kinds of rule exist:
 *  - City-scoped: Rick Wilson's watcher (Tamara) is only copied on his Edmonton
 *    leads, never his Calgary leads. When the lead's location can't be confirmed
 *    as Edmonton, nobody is added.
 *  - Lead-type scoped: Benny's watcher (Tamara) is only copied on his Tile
 *    leads, never his other renovation types.
 *
 * Keys are lowercased rep emails. Returns an array of lowercased email
 * addresses to add as CCs, always excluding the rep themselves.
 */

export type LeadAssignmentContext =
  | {
      city?: string | null;
      region?: string | null;
      address?: string | null;
      store_name?: string | null;
      renovation_type?: string | null;
      lead_type?: string | null;
    }
  | string
  | null
  | undefined;

/** Rep -> watcher emails, applied only to leads in `city`. */
const CITY_SCOPED_WATCHERS: Record<string, { city: string; watchers: string[] }> = {
  'rick.wilson@tricoastrenos.com': {
    city: 'edmonton',
    watchers: ['tamara@tricoastrenos.com'],
  },
};

/** Rep -> watcher emails, applied only to leads of one renovation/lead type. */
const LEAD_TYPE_SCOPED_WATCHERS: Record<string, { type: 'tile'; watchers: string[] }> = {
  'benny@tricoastrenos.com': {
    type: 'tile',
    watchers: ['tamara@tricoastrenos.com'],
  },
};

function locationText(location: LeadAssignmentContext): string {
  if (!location) return '';
  if (typeof location === 'string') return location.toLowerCase();
  return [location.city, location.store_name, location.address, location.region]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function leadTypeText(context: LeadAssignmentContext): string {
  if (!context || typeof context === 'string') return '';
  return [context.renovation_type, context.lead_type].filter(Boolean).join(' ').toLowerCase();
}

/** True only when the lead's own location text names the given city (and not a known other one). */
function isLeadInCity(location: LeadAssignmentContext, city: string): boolean {
  const text = locationText(location);
  if (!text) return false;
  // Explicit other-city markers win, so "Calgary" never reads as Edmonton.
  if (city === 'edmonton' && /\bcalgary\b/.test(text)) return false;
  return new RegExp(`\\b${city}\\b`).test(text);
}

/** True only when the lead's renovation type / lead type is the given kind. */
function isLeadOfType(context: LeadAssignmentContext, type: 'tile'): boolean {
  const text = leadTypeText(context);
  if (!text) return false;
  if (type === 'tile') return /\btiles?\b/.test(text);
  return false;
}

export function getLeadAssignmentWatchers(
  repEmail: string | undefined | null,
  context?: LeadAssignmentContext,
): string[] {
  if (!repEmail) return [];
  const key = repEmail.trim().toLowerCase();
  if (!key) return [];

  const watchers: string[] = [];

  const cityRule = CITY_SCOPED_WATCHERS[key];
  if (cityRule && isLeadInCity(context, cityRule.city)) watchers.push(...cityRule.watchers);

  const typeRule = LEAD_TYPE_SCOPED_WATCHERS[key];
  if (typeRule && isLeadOfType(context, typeRule.type)) watchers.push(...typeRule.watchers);

  return [...new Set(watchers.map((e) => e.toLowerCase()))].filter((e) => e !== key);
}