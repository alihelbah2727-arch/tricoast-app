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

// New UI (owner, 2026-12-14): a lead put On Hold or Pending needs a reason too (list confirmed
// by the owner the same day). Kept in the same reason field, which means "the reason for the
// lead's current status".
export const HOLD_REASONS = [
  'Customer not ready yet',
  'Waiting on financing',
  'Waiting on Home Depot',
  'Waiting on permits or condo approval',
  'Waiting on product or design choices',
  'Customer away for now',
  'Other',
];

// Statuses that must never be saved without a reason code.
export const REASON_REQUIRED_STATUSES = ['Lost', 'No Opportunity', 'On Hold', 'Pending'];

export const requiresClosingReason = (status) => REASON_REQUIRED_STATUSES.includes(status);

export const closingReasonsFor = (status) => {
  if (status === 'Lost') return LOST_REASONS;
  if (status === 'No Opportunity') return NO_OPPORTUNITY_REASONS;
  if (status === 'On Hold' || status === 'Pending') return HOLD_REASONS;
  return WIN_REASONS;
};
// New UI (owner, 2026-12-14, O29): On Hold and Pending also need a check-back date, or an
// explicit "not sure". Needs attention skips the lead until that date.
export const CHECK_BACK_STATUSES = ['On Hold', 'Pending'];
export const needsCheckBack = (status) => CHECK_BACK_STATUSES.includes(status);
/** True when the check-back question was answered: a date, or "not sure" ticked. */
export const checkBackAnswered = (rec) => Boolean(String(rec?.hold_check_back_date || '').trim()) || rec?.hold_check_back_unsure === true;
/** The lead's check-back date (YYYY-MM-DD) when it is On Hold / Pending and the date is after `today`. */
export const checkBackLater = (lead, today) => {
  if (!needsCheckBack(lead?.status)) return '';
  const d = String(lead?.hold_check_back_date || '').slice(0, 10);
  return d && d > today ? d : '';
};
