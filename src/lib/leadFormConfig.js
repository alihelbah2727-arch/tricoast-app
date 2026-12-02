/**
 * Shared configuration for every "add a lead" form — the Leads page's Add Lead
 * dialog and the New Quote dialog's "Create a New Lead & Quote" step. Keeping the
 * defaults here means both surfaces offer the same options and start from the
 * same empty state.
 */

export const DEFAULT_RENOVATION_TYPES = ['3PC Bathroom', '4 Piece Bathroom', 'Powder Room', 'Basement Bath New Build', 'Full Kitchen Renovation', 'Miscellaneous Fees', 'Tub to Shower Conversion', 'Tile Install'];

export const SOURCES = ['Walk-in', 'Phone', 'Online', 'Home Depot', 'Meta', 'Referral', 'Other'];

export const LEAD_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending', 'Lost', 'Sold', 'No Opportunity', 'Cancelled'];

export const CANADIAN_REGIONS = ['Alberta','Calgary','Edmonton','Red Deer','British Columbia','Vancouver - Mainland','Victoria','Kelowna','Manitoba','New Brunswick','Newfoundland and Labrador','Northwest Territories','Nova Scotia','Nunavut','Ontario','GTA','Ottawa','Prince Edward Island','Quebec','Montreal','Quebec City','Saskatchewan','Yukon'];

export const EMPTY_FORM = {
  booking_id: '',
  customer_name: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  postal_code: '',
  lead_type: '',
  renovation_type: '',
  project_type: '',
  region: '',
  store_number: '',
  store_name: '',
  assigned_to_email: '',
  assigned_to_name: '',
  status: 'New',
  notes: '',
  source: '',
  site_visit_date: '',
  site_visit_time_window: '',
  site_visit_start_time: '',
  site_visit_end_time: '',
  closing_reason_category: '',
  closing_reason_notes: '',
};

export const generatePrivateLeadNumber = () => `PL-${Math.floor(100000 + Math.random() * 900000)}`;