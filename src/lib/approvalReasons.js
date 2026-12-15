// New UI: why a quote is waiting for a manager's approval, and what the manager should
// look at, in plain words. One rule for the Approvals page, the Quotes list and the
// quote editor, so the three always say the same thing.
//
// A quote is put in the approval queue (approval_status 'pending_approval') by:
//   1. its consultant pressing "Request approval", which the editor asks for when the
//      consultant's user record has "requires quote approval" ticked (every quote);
//   2. reopening an auto-archived or trashed quote (shared/quoteReactivation.ts), which
//      also sets lifecycle_review_required: the prices must be checked before it goes out;
//   3. a manager taking back an approval (Approvals page, "Unapprove").
// Hand-typed (custom) lines need their own approval, line by line, on the Custom lines tab.
// None of these paths records a reason on the quote itself, so the reasons are worked
// out from the quote, its consultant and its lines.

const money = (n) => `$${Math.round(Number(n) || 0).toLocaleString('en-CA')}`;

/**
 * @param {object} p
 * @param {object} p.quote            the Quote record
 * @param {object} [p.rep]            the consultant's User record, when known
 * @param {Array}  [p.pendingLines]   the quote's hand-typed lines still waiting (is_custom, approval_status 'Pending')
 * @returns {{ key: string, text: string }[]}
 */
export function quoteApprovalReasons({ quote, rep, pendingLines = [] }) {
  const out = [];
  if (!quote) return out;
  const repName = rep?.full_name || quote.sales_rep_name || 'The consultant';
  const reopened = !!(quote.lifecycle_review_required || quote.lifecycle_reactivated_at);
  if (rep?.requires_quote_approval) {
    const alone = !reopened && !pendingLines.length;
    out.push({ key: 'rep_flag', text: `${repName} must get every quote approved (set on their user profile).${alone ? ' Nothing on this quote was flagged: review the whole quote.' : ''}` });
  }
  if (reopened) {
    const when = String(quote.lifecycle_reactivated_at || '').slice(0, 10);
    out.push({ key: 'reopened', text: `Reopened from the archive${when ? ` on ${when}` : ''}. Check the prices are still right before it goes out again.` });
  }
  if (pendingLines.length) {
    const priceOf = (l) => Number(l.total_price) || (Number(l.unit_price) || 0) * (Number(l.quantity) || 1);
    const sum = pendingLines.reduce((s, l) => s + priceOf(l), 0);
    const noPrice = pendingLines.filter((l) => !priceOf(l)).length;
    const n = pendingLines.length;
    const priceNote = noPrice === n ? 'no price entered' : `${money(sum)}${noPrice ? `, ${noPrice} with no price` : ''}`;
    out.push({ key: 'custom_lines', text: `${n} hand-typed line${n === 1 ? '' : 's'} waiting (${priceNote}), approved line by line on the Custom lines tab.` });
  }
  if (!out.length) {
    out.push({ key: 'unknown', text: rep
      ? `No reason found: ${repName} no longer needs approval and nothing on the quote needs it. It may have been sent before that changed, or an approval was taken back.`
      : 'No reason found on the quote.' });
  }
  return out;
}

/** The facts a manager checks before approving, as short labels. `warn` marks the unusual ones. */
export function quoteReviewFacts(quote) {
  if (!quote) return [];
  const out = [];
  out.push({ key: 'total', text: `Total ${money(quote.manual_total_override ?? quote.total)}` });
  if (quote.manual_total_override !== null && quote.manual_total_override !== undefined && quote.manual_total_override !== '') {
    out.push({ key: 'override', text: `Total typed by hand (calculated ${money(quote.total)})`, warn: true });
  }
  if (Number(quote.material_total) > 0) out.push({ key: 'materials', text: `Materials ${money(quote.material_total)}` });
  out.push({ key: 'mgmt', text: quote.management_fee_enabled ? `Management fee ${money(quote.management_fee)}` : 'No management fee' });
  if (quote.condo_charge_enabled) out.push({ key: 'condo', text: `Condo charge ${money(quote.condo_charge)}` });
  if (quote.contingency_enabled && Number(quote.contingency_amount) > 0) out.push({ key: 'contingency', text: `Contingency ${money(quote.contingency_amount)}` });
  if (Number(quote.commission_percent) > 0) out.push({ key: 'commission', text: `Commission ${quote.commission_percent}%` });
  return out;
}

/** Days since the approval was asked for (whole days, never negative). */
export function daysWaiting(quote, now = Date.now()) {
  const t = Date.parse(quote?.approval_requested_at || '');
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 86400000)) : null;
}
