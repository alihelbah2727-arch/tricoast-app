// Constants shared by the Quote Builder screen. Kept out of the page file so the
// page stays within a size that can be edited safely.

export const DEFAULT_RENO_TYPES = ['3PC Bathroom', '4 Piece Bathroom', 'Powder Room', 'Basement Bath New Build', 'Full Kitchen Renovation', 'Home Renos', 'Miscellaneous Fees', 'Tub to Shower Conversion', 'Tile Install'];

export const STATUSES = ['New', 'Pending', 'Sent', 'Sold', 'Sold Paid in Full', 'Merged', 'Cancelled'];

export const VALID_STATUSES = new Set(STATUSES);

export const CANADIAN_REGIONS = [
  'Alberta', 'Calgary', 'Edmonton', 'Red Deer',
  'British Columbia', 'Vancouver - Mainland', 'Victoria', 'Kelowna',
  'Manitoba',
  'New Brunswick',
  'Newfoundland and Labrador',
  'Northwest Territories',
  'Nova Scotia',
  'Nunavut',
  'Ontario', 'GTA', 'Ottawa',
  'Prince Edward Island',
  'Quebec', 'Montreal', 'Quebec City',
  'Saskatchewan',
  'Yukon',
];

// The BC general permit line the top-level condo toggle adds, complete with its
// labour-scope pricing. Kept here so the page file stays editable.
export const GENERAL_PERMIT_ITEM_TOP = {
  _key: 'general-permit-bc',
  category: 'Permits',
  service_type: 'Permits',
  line_item_name: 'General Permit',
  description: 'General Permit',
  quantity: 1,
  unit_price: 400,
  total_price: 400,
  is_custom: false,
  is_optional: false,
  approval_status: 'N/A',
  sort_order: 0,
  quote_id: '',
  scope_labour_prices: { Labour: 250, Plumbing: 0, Electrical: 0, HVAC: 0 },
  _is_strata_permit: true,
};

// Payment milestone fields are owned by the Finance flow (auto-populated when a
// quote is marked Sold, verified from the Payments screen). The quote builder
// only displays them, so they are stripped from its save payload — writing back
// a not-yet-loaded or stale copy would wipe payments finance has to verify.
export const PAYMENT_MILESTONE_FIELDS = [
  'payment_1_amount', 'payment_1_date', 'payment_1_verified', 'payment_1_status',
  'payment_1_declined_notes', 'payment_1_reprocess_date',
  'payment_2_amount', 'payment_2_date', 'payment_2_verified', 'payment_2_status',
  'payment_2_declined_notes', 'payment_2_reprocess_date',
  'payment_3_amount', 'payment_3_date', 'payment_3_verified', 'payment_3_status',
  'payment_3_declined_notes', 'payment_3_reprocess_date',
  'addon_payment_date', 'addon_payment_verified',
];