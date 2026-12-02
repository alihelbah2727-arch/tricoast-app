/**
 * Keeping the open Quote Builder in step with a custom line item's approval.
 *
 * The builder loads its service lines once and then holds them in memory. A
 * decision taken elsewhere (Approvals page, another admin, another tab) is
 * stored on the record, but the editor kept its pre-approval copy: the approved
 * price and wording never appeared on screen, and the next autosave wrote that
 * stale copy back over them.
 *
 * Everything the approval owns lives in one list here, so the merge and the save
 * agree on which fields a decision is allowed to move.
 */

import { useEffect } from 'react';

export const APPROVAL_OWNED_FIELDS = [
  'approval_status',
  'approved_unit_price',
  'approved_by',
  'approved_at',
  'approval_reset_at',
  'unit_price',
  'total_price',
  'line_item_name',
  'description',
  'assigned_scopes',
  'scope_labour_prices',
  'scope_description',
];

/**
 * Adopt the server's approval values onto the rows on screen.
 *
 * Only rows whose decision actually moved are touched (status, decision
 * timestamp or reset stamp differ), so a refetch never rewrites wording a rep is
 * in the middle of typing on an unrelated row.
 */
export function mergeApprovalDecisions(rows = [], serverRows = []) {
  const byId = new Map();
  (serverRows || []).forEach((r) => { if (r?.id) byId.set(String(r.id), r); });
  if (!byId.size) return rows;

  let changed = false;
  const next = (rows || []).map((row) => {
    const server = row?.id ? byId.get(String(row.id)) : null;
    if (!server) return row;
    const decisionMoved =
      server.approval_status !== row.approval_status ||
      String(server.approved_at ?? '') !== String(row.approved_at ?? '') ||
      String(server.approval_reset_at ?? '') !== String(row.approval_reset_at ?? '');
    if (!decisionMoved) return row;

    const merged = { ...row };
    APPROVAL_OWNED_FIELDS.forEach((f) => {
      if (server[f] !== undefined) merged[f] = server[f];
    });
    changed = true;
    return merged;
  });

  return changed ? next : rows;
}

/**
 * Adopt approval decisions that landed on the server into the open editor.
 * `loaded` guards the first render, so the merge never runs before the editor
 * has taken its own copy of the rows.
 */
export function useApprovalDecisionSync({ isNew, loaded, serverRows, setRows }) {
  useEffect(() => {
    if (isNew || !loaded || !loaded()) return;
    setRows(prev => mergeApprovalDecisions(prev, serverRows));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverRows, isNew]);
}