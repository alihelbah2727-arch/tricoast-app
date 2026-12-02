// Reason codes offered when a lead is closed out. Kept in one place so the
// status-change dialog, the lead form and the lead's reason panel always offer
// the same options.
export const WIN_REASONS = [
  'Strong Relationship',
  'Best Value',
  'Referral',
  'Price',
  'Timeline',
  'Other',
];

export const NO_OPPORTUNITY_REASONS = [
  'Duplicate lead',
  'Outside of service area',
  'Customer information missing',
  'Customer unreachable',
  'Service not offered',
  'Wrong program',
  'Test lead',
  'Other',
];

export const LOST_REASONS = [
  'Quoted - Over CX budget',
  'Quoted Virtually - Over CX budget',
  'Quoted - Unrealistic Timeline for Completion',
  'Quoted - Not approved for HD finance',
  'Quoted - No response after',
  'Quoted - Work already completed',
  'Quoted - Hired another contractor',
  'Quoted - Reno on hold for now',
  'Other',
];

// Statuses that must never be saved without a reason code.
export const REASON_REQUIRED_STATUSES = ['Lost', 'No Opportunity'];

export const requiresClosingReason = (status) => REASON_REQUIRED_STATUSES.includes(status);

export const closingReasonsFor = (status) => {
  if (status === 'Lost') return LOST_REASONS;
  if (status === 'No Opportunity') return NO_OPPORTUNITY_REASONS;
  return WIN_REASONS;
};