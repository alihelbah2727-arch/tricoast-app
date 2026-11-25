// Deterministic mapping from a Home Depot email "Service"/"Project Type" string
// to Tri Coast's canonical lead_type (top-level category) and renovation_type
// (subcategory). The Outlook lead parser uses this so the Lead Intake "Lead Type"
// column and lead-type-based routing are populated consistently — the LLM only
// confidently returns "Tub to Shower Conversion", so generic service names like
// "Bathroom Renovation Services" would otherwise leave lead_type blank.
//
// Values must stay within the Lead entity enums:
//   lead_type: Bathroom | Cancelled Purchase Order | Revised Purchase Order |
//              Purchase Order | Basement | Measure | Accessible Homes |
//              INSTALL | Kitchen | Tiles
//   renovation_type: 3PC Bathroom | 4 Piece Bathroom | Powder Room |
//              Basement Bath New Build | Full Kitchen Renovation | Home Renos |
//              Miscellaneous Fees | Tub to Shower Conversion | Tile Install

export function deriveLeadTypes(serviceName: string | null | undefined): {
  lead_type: string | null;
  renovation_type: string | null;
} {
  if (!serviceName) return { lead_type: null, renovation_type: null };
  const s = String(serviceName).toLowerCase();

  if (s.includes('tub to shower') || s.includes('tub-to-shower')) {
    return { lead_type: 'Tub to Shower Conversion', renovation_type: 'Tub to Shower Conversion' };
  }
  // Renos for Realtors is its own Lead Type (realtor-referral jobs). It has no
  // renovation_type subcategory — match the service-name keyword and tag the
  // lead_type so it flows through intake while generic/unrecognized service
  // names are held out.
  if (s.includes('realtor') || s.includes('renos for realtors')) {
    return { lead_type: 'Renos for Realtors', renovation_type: null };
  }
  if (s.includes('tile') || (s.includes('floor') && s.includes('install'))) {
    return { lead_type: 'Tiles', renovation_type: 'Tile Install' };
  }
  if (s.includes('kitchen')) {
    return { lead_type: 'Kitchen', renovation_type: 'Full Kitchen Renovation' };
  }
  if (s.includes('basement')) {
    return { lead_type: 'Basement', renovation_type: 'Basement Bath New Build' };
  }
  if (s.includes('bathroom') || s.includes('bath')) {
    return { lead_type: 'Bathroom', renovation_type: '3PC Bathroom' };
  }
  if (s.includes('measure') || s.includes('measuring')) {
    return { lead_type: 'Measure', renovation_type: null };
  }
  if (s.includes('accessible') || s.includes('mobility') || s.includes('aging in place')) {
    return { lead_type: 'Accessible Homes', renovation_type: 'Home Renos' };
  }
  if (s.includes('purchase order') || s.includes('supply & install') || s.includes('supply and install')) {
    return { lead_type: 'INSTALL', renovation_type: 'Home Renos' };
  }
  return { lead_type: null, renovation_type: null };
}

// The email parser's LLM sometimes returns a free-text variant ("3 Piece
// Bathroom") instead of the canonical enum value ("3PC Bathroom"). Lead-type and
// store allocations are matched on the canonical value, so an un-normalized
// variant silently drops the lead out of routing. Map the known aliases back to
// the enum; anything else is returned trimmed and unchanged.
const RENOVATION_TYPE_ALIASES: Record<string, string> = {
  '3 piece bathroom': '3PC Bathroom',
  '3pc bathroom': '3PC Bathroom',
  '3-pc bathroom': '3PC Bathroom',
  '3 piece bath': '3PC Bathroom',
  '4 piece bathroom': '4 Piece Bathroom',
  '4pc bathroom': '4 Piece Bathroom',
  '4-pc bathroom': '4 Piece Bathroom',
  'powder room': 'Powder Room',
  'basement bath new build': 'Basement Bath New Build',
  'full kitchen renovation': 'Full Kitchen Renovation',
  'home renos': 'Home Renos',
  'miscellaneous fees': 'Miscellaneous Fees',
  'tub to shower conversion': 'Tub to Shower Conversion',
  'tub-to-shower conversion': 'Tub to Shower Conversion',
  'tile install': 'Tile Install',
};

export function canonicalRenovationType(value: string | null | undefined): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  if (!s) return null;
  return RENOVATION_TYPE_ALIASES[s.toLowerCase()] || s;
}