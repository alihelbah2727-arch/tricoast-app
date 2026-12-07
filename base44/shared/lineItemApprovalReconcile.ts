/**
 * The Quote Builder's save reconciliation for a custom line item's approval.
 *
 * The builder holds its rows in memory. A decision taken while that editor is
 * open (in Approvals, or by an admin in the builder itself) is stored on the
 * record, but the editor's copy may predate it. Writing that copy back verbatim
 * silently undid the decision, so the save reconciles the two here.
 *
 * Extracted from saveQuoteLineItems so the rules can be regression-tested
 * without a live quote: a deliberate edit (a re-price, a scope price, a
 * rewording) always wins, and only a copy that provably predates the decision
 * is overridden by it.
 */

const num = (v: any, fallback: number) => {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/** Fields a stored decision owns when a stale copy is overridden by it. */
export const DECISION_OWNED_FIELDS = [
  'line_item_name', 'description', 'assigned_scopes', 'scope_labour_prices', 'scope_description',
];

export function reconcileApprovalDecision(stored: any, incoming: any) {
  if (!stored || !incoming) return incoming;
  if (!['Approved', 'Rejected'].includes(stored.approval_status)) return incoming;
  const incomingStatus = incoming.approval_status;
  // The line stopped being a custom item — a deliberate change of kind.
  if (incomingStatus === 'N/A') return incoming;
  const decidedAt = stored.approved_at ? Date.parse(stored.approved_at) : 0;
  const incomingDecidedAt = incoming.approved_at ? Date.parse(incoming.approved_at) : 0;
  const resetAt = incoming.approval_reset_at ? Date.parse(incoming.approval_reset_at) : 0;
  if (resetAt && resetAt >= decidedAt) return incoming;
  // A decision stored without a timestamp (approved straight from the Quote
  // Builder, which used to record the status alone) can't be told apart from a
  // stale copy — and treating the editor's row as stale silently reverted the
  // approver's own scope pricing and wording on the next save. With no decision
  // time to compare against, the payload the approver just saved wins.
  if (!decidedAt) return incoming;
  // A copy carrying the stored decision's own timestamp was loaded AFTER that
  // decision, so its edits (a re-price, a rewording) are deliberate.
  if (incomingStatus && incomingStatus !== 'Pending' && incomingDecidedAt && incomingDecidedAt >= decidedAt) {
    // A re-price always moves the line price and the approved price together.
    // When only the line price moved, the row is a stale copy of the same
    // decision — that is how an approved $750 line dropped back to $550.
    const sameApproval = num(incoming.approved_unit_price, 0) === num(stored.approved_unit_price, 0);
    const priceMoved = num(incoming.unit_price, 0) !== num(stored.unit_price, 0);
    if (!sameApproval || !priceMoved) return incoming;
  }
  // Anything else is an editor copy that never saw the decision. It keeps the
  // decision AND the price and wording the approver set — the same fields the
  // Approvals page writes — so a 5-second autosave can't undo an approval.
  const unitPrice = num(stored.unit_price, 0);
  const kept: any = {
    ...incoming,
    approval_status: stored.approval_status,
    approved_unit_price: stored.approved_unit_price ?? incoming.approved_unit_price,
    approved_by: stored.approved_by ?? incoming.approved_by,
    approved_at: stored.approved_at ?? incoming.approved_at,
    unit_price: unitPrice,
    total_price: unitPrice * num(incoming.quantity, 1),
  };
  DECISION_OWNED_FIELDS.forEach((f) => {
    if (stored[f] !== undefined) kept[f] = stored[f];
  });
  return kept;
}