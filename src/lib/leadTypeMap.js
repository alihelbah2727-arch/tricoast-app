// Hierarchical lead type → renovation type mapping.
// Lead type is the top-level category; renovation types are subcategories
// filtered by the selected lead type. Add or adjust entries here to change
// which renovation types appear under each lead type.

export const LEAD_TYPES = [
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

export const RENOVATION_TYPES = [
  '3PC Bathroom',
  '4 Piece Bathroom',
  'Powder Room',
  'Basement Bath New Build',
  'Full Kitchen Renovation',
  'Home Renos',
  'Miscellaneous Fees',
  'Tub to Shower Conversion',
  'Tile Install',
];

export const LEAD_TYPE_RENOVATION_MAP = {
  Bathroom: ['3PC Bathroom', '4 Piece Bathroom', 'Powder Room', 'Basement Bath New Build'],
  'Tub to Shower Conversion': ['Tub to Shower Conversion'],
  Kitchen: ['Full Kitchen Renovation'],
  Tiles: ['Tile Install'],
  Basement: ['Basement Bath New Build'],
  Measure: RENOVATION_TYPES,
  'Accessible Homes': ['Home Renos'],
  INSTALL: ['Home Renos', 'Tile Install'],
  'Purchase Order': ['Miscellaneous Fees'],
  'Revised Purchase Order': ['Miscellaneous Fees'],
  'Cancelled Purchase Order': ['Miscellaneous Fees'],
};

// Returns the renovation types available as subcategories for a lead type.
// Falls back to the full renovation type list when the lead type is unset or unknown.
export const renovationTypesForLeadType = (leadType) =>
  (leadType && LEAD_TYPE_RENOVATION_MAP[leadType]) || RENOVATION_TYPES;

// Priority reverse map: renovation_type → canonical lead_type.
// When a renovation type sits under multiple lead types (e.g. Basement Bath New
// Build is in both Bathroom and Basement), the entry here is the most specific
// primary categorization and mirrors the intake mapper in leadTypeMapper.ts.
export const LEAD_TYPE_BY_RENOVATION = {
  '3PC Bathroom': 'Bathroom',
  '4 Piece Bathroom': 'Bathroom',
  'Powder Room': 'Bathroom',
  'Basement Bath New Build': 'Basement',
  'Full Kitchen Renovation': 'Kitchen',
  'Home Renos': 'Accessible Homes',
  'Miscellaneous Fees': 'Purchase Order',
  'Tub to Shower Conversion': 'Tub to Shower Conversion',
  'Tile Install': 'Tiles',
};

// Returns the canonical lead type for a renovation type, or null when unmapped.
export const leadTypeForRenovationType = (renovationType) =>
  (renovationType && LEAD_TYPE_BY_RENOVATION[renovationType]) || null;

// Resolve the display lead type for a lead: prefer the lead's own lead_type,
// then derive it from the lead's renovation_type, then fall back to the latest
// associated quote's renovation_type. Returns '' when nothing can be derived.
export const resolveLeadType = (lead, quotes = []) => {
  if (lead?.lead_type) return lead.lead_type;
  const reno = lead?.renovation_type || quotes?.[0]?.renovation_type;
  return leadTypeForRenovationType(reno) || '';
};