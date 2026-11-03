/**
 * Returns extra CC recipients who should receive a copy of a lead-assignment
 * notification for the given assigned rep. Lets a second person stay informed
 * when a particular rep receives a lead, without changing the rep's own
 * notification.
 *
 * A rep's watchers can be limited to one city: Rick Wilson's watcher (Tamara)
 * is only copied on his Edmonton leads, never his Calgary leads. When the
 * lead's location can't be confirmed as Edmonton, nobody is added.
 *
 * Keys are lowercased rep emails. Returns an array of lowercased email
 * addresses to add as CCs, always excluding the rep themselves.
 */

export type LeadLocation =
  | {
      city?: string | null;
      region?: string | null;
      address?: string | null;
      store_name?: string | null;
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

function locationText(location: LeadLocation): string {
  if (!location) return '';
  if (typeof location === 'string') return location.toLowerCase();
  return [location.city, location.store_name, location.address, location.region]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

/** True only when the lead's own location text names the given city (and not a known other one). */
function isLeadInCity(location: LeadLocation, city: string): boolean {
  const text = locationText(location);
  if (!text) return false;
  // Explicit other-city markers win, so "Calgary" never reads as Edmonton.
  if (city === 'edmonton' && /\bcalgary\b/.test(text)) return false;
  return new RegExp(`\\b${city}\\b`).test(text);
}

export function getLeadAssignmentWatchers(repEmail: string | undefined | null, location?: LeadLocation): string[] {
  if (!repEmail) return [];
  const key = repEmail.trim().toLowerCase();
  if (!key) return [];
  const rule = CITY_SCOPED_WATCHERS[key];
  if (!rule) return [];
  if (!isLeadInCity(location, rule.city)) return [];
  return rule.watchers.filter((e) => e.toLowerCase() !== key);
}