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
  Bathroom: ['3PC Bathroom', '4 Piece Bathroom', 'Powder Room', 'Tub to Shower Conversion', 'Basement Bath New Build'],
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