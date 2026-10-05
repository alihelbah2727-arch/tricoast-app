// Lead Type intake controls — shared read helpers used by every lead-intake
// entry point (parsed Outlook email, Home Depot API) so a paused Lead Type
// consistently holds leads out of intake (they are not created).
//
// The toggles live on the LeadTypeIntakeControl entity (one record per
// canonical Lead Type). A Lead Type is paused only when a control record
// exists for it with enabled=false. Lead Types without a record default to
// enabled (intake runs normally).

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
// predictable: pause that Lead Type to hold those HD leads out.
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

// Load every Lead Type intake control and return the set of Lead Types that
// are currently paused (enabled=false). Runs as the service role so it works
// from any intake function regardless of the calling user.
export async function getPausedLeadTypes(base44: any): Promise<Set<string>> {
  try {
    const controls = await base44.asServiceRole.entities.LeadTypeIntakeControl.list('-updated_date', 200);
    const paused = new Set<string>();
    for (const c of controls || []) {
      if (c && c.lead_type && c.enabled === false) paused.add(c.lead_type);
    }
    return paused;
  } catch (e) {
    // If the entity read fails, never block intake — fail open.
    console.log('[leadTypeIntake] Could not load intake controls, failing open:', (e as Error)?.message || e);
    return new Set();
  }
}

// True when the given Lead Type is paused (held out of intake).
export async function isLeadTypePaused(base44: any, leadType: string | null | undefined): Promise<boolean> {
  if (!leadType) return false;
  const paused = await getPausedLeadTypes(base44);
  return paused.has(String(leadType).trim());
}