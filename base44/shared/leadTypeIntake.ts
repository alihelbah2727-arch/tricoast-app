// Lead Type intake controls — shared allow-list helpers used by every lead-intake
// entry point (parsed Outlook email, Home Depot JSON API, Home Depot XML API) so
// only Lead Types an admin has explicitly enabled can enter intake.
//
// The toggles live on the LeadTypeIntakeControl entity (one record per
// canonical Lead Type). The ENABLED set is the authoritative allow-list: a Lead
// Type enters intake ONLY when a control record exists for it with enabled=true.
// A Lead Type with enabled=false (explicitly paused) or no record at all is held
// out of intake (the lead is not created).

// Canonical Lead Types — kept in sync with src/lib/leadTypeMap.js.
export const CANONICAL_LEAD_TYPES: string[] = [
  'Bathroom',
  'Tub to Shower Conversion',
  'Cancelled Purchase Order',
  'Revised Purchase Order',
  'Purchase Order',
  'Basement',
  'Measure',
  'Accessible Homes',
  'INSTALL',
  'Kitchen',
  'Tiles',
  'Renos for Realtors',
];

// Renovation type → primary canonical Lead Type. Used by intake paths that
// only have a renovation_type (e.g. the Home Depot API) to gate on Lead Type.
// Each renovation type maps to exactly one Lead Type so the gate is
// predictable: disable that Lead Type to hold those HD leads out.
const RENOVATION_TO_LEAD_TYPE: Record<string, string> = {
  '3PC Bathroom': 'Bathroom',
  '4 Piece Bathroom': 'Bathroom',
  'Powder Room': 'Bathroom',
  'Tub to Shower Conversion': 'Tub to Shower Conversion',
  'Basement Bath New Build': 'Basement',
  'Full Kitchen Renovation': 'Kitchen',
  'Tile Install': 'Tiles',
  'Home Renos': 'Accessible Homes',
  'Miscellaneous Fees': 'Purchase Order',
};

export function deriveLeadTypeFromRenovation(renovationType: string | null | undefined): string | null {
  if (!renovationType) return null;
  return RENOVATION_TO_LEAD_TYPE[String(renovationType).trim()] || null;
}

// Derive the canonical Lead Type from whatever an incoming payload carries —
// a renovation_type (subcategory) and/or a raw lead_type string. Handles the
// "Renos for Realtors" case, which has no renovation_type subcategory but IS a
// canonical Lead Type that arrives in the payload's lead_type field. Returns the
// canonical Lead Type when recognized, else null (held out as unrecognized).
export function deriveCanonicalLeadType(
  renovationType: string | null | undefined,
  rawLeadType: string | null | undefined
): string | null {
  if (renovationType) {
    const lt = RENOVATION_TO_LEAD_TYPE[String(renovationType).trim()];
    if (lt) return lt;
  }
  if (rawLeadType) {
    const t = String(rawLeadType).trim();
    if (CANONICAL_LEAD_TYPES.includes(t)) return t;
    // Some payloads carry a renovation_type value in the lead_type field.
    const lt = RENOVATION_TO_LEAD_TYPE[t];
    if (lt) return lt;
  }
  return null;
}

// Load every Lead Type intake control and return the set of Lead Types that
// are currently enabled (the allow-list). Runs as the service role so it works
// from any intake function regardless of the calling user.
//
// Controls come in two scopes:
//  - global   : record with no store_number — applies to every store
//  - override : record with a store_number — applies only to that store and
//               takes precedence over the global record for the same Lead Type
// When `storeNumber` is given, a store override (enabled OR paused) wins; if the
// store has no override for the type, the global setting decides. When no store
// number is given, only the global records are considered.
export async function getAllowedLeadTypes(base44: any, storeNumber?: string | null): Promise<Set<string>> {
  try {
    const controls = await base44.asServiceRole.entities.LeadTypeIntakeControl.list('-updated_date', 2000);
    const store = storeNumber ? String(storeNumber).trim() : '';
    const globalEnabled = new Map<string, boolean>();
    const storeEnabled = new Map<string, boolean>();
    for (const c of controls || []) {
      if (!c || !c.lead_type) continue;
      const cStore = c.store_number ? String(c.store_number).trim() : '';
      if (!cStore) globalEnabled.set(c.lead_type, c.enabled === true);
      else if (store && cStore === store) storeEnabled.set(c.lead_type, c.enabled === true);
    }
    const allowed = new Set<string>();
    for (const [lt, on] of globalEnabled) if (on) allowed.add(lt);
    for (const [lt, on] of storeEnabled) {
      if (on) allowed.add(lt);
      else allowed.delete(lt);
    }
    return allowed;
  } catch (e) {
    // If the entity read fails, never block intake — fail open.
    console.log('[leadTypeIntake] Could not load intake controls, failing open:', (e as Error)?.message || e);
    return null as unknown as Set<string>;
  }
}

// True when the given Lead Type is on the allow-list (enabled) for the given
// store (store override first, then the global setting). When the control store
// cannot be read (fail open), every recognized type is allowed.
export async function isLeadTypeAllowed(
  base44: any,
  leadType: string | null | undefined,
  storeNumber?: string | null
): Promise<boolean> {
  if (!leadType) return false;
  const allowed = await getAllowedLeadTypes(base44, storeNumber);
  if (allowed === null) return true; // fail open
  return allowed.has(String(leadType).trim());
}

// True when the given Lead Type is explicitly paused (record with enabled=false).
// Kept for compatibility; the allow-list check (isLeadTypeAllowed) is the
// authoritative gate — a paused type is simply not on the allow-list.
export async function getPausedLeadTypes(base44: any): Promise<Set<string>> {
  try {
    const controls = await base44.asServiceRole.entities.LeadTypeIntakeControl.list('-updated_date', 200);
    const paused = new Set<string>();
    for (const c of controls || []) {
      if (c && c.lead_type && c.enabled === false) paused.add(c.lead_type);
    }
    return paused;
  } catch (e) {
    console.log('[leadTypeIntake] Could not load intake controls:', (e as Error)?.message || e);
    return new Set();
  }
}

export async function isLeadTypePaused(base44: any, leadType: string | null | undefined): Promise<boolean> {
  if (!leadType) return false;
  const paused = await getPausedLeadTypes(base44);
  return paused.has(String(leadType).trim());
}