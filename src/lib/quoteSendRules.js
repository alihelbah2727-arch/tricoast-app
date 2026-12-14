// When a quote (or its contract) may be sent to the customer.
//
// One rule, used by the Preview screen's send buttons and by the quote editor's Send menu
// (new UI), so the two can never disagree. The rule itself is unchanged from the Preview
// screen: admins and sales managers can always send; anyone else is stopped while the quote
// waits for approval, or when the quote's consultant must get approval and does not have it.
// Hand-typed (custom) lines still waiting for approval stop everyone.

export function isQuoteApprover(user) {
  return user?.role === 'admin' || user?.role === 'sales_manager';
}

/**
 * @param {object} p
 * @param {object} p.quote        the Quote record
 * @param {object} p.user         the signed-in user
 * @param {object} [p.repProfile] the User record of the quote's consultant
 * @param {Array}  [p.services]   the quote's service lines
 * @returns {{ blocked: boolean, reason: string, approvalBlocked: boolean, customItemsPending: boolean }}
 */
export function quoteSendBlock({ quote, user, repProfile, services = [] }) {
  const approvalStatus = quote?.approval_status || 'not_required';
  const repRequiresApproval = !!repProfile?.requires_quote_approval;
  const approvalBlocked = !isQuoteApprover(user)
    && (approvalStatus === 'pending_approval' || (repRequiresApproval && approvalStatus !== 'approved'));
  const customItemsPending = (services || []).some(s => s.is_custom && s.approval_status === 'Pending');

  let reason = '';
  if (customItemsPending) reason = 'Custom line items pending approval';
  else if (approvalBlocked) {
    reason = approvalStatus === 'pending_approval'
      ? 'Waiting for a manager to approve this quote'
      : approvalStatus === 'rejected'
        ? 'This quote was rejected. Fix it and ask for approval again'
        : 'Quote must be approved by an admin before sending';
  }
  return { blocked: approvalBlocked || customItemsPending, reason, approvalBlocked, customItemsPending };
}
