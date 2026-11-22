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