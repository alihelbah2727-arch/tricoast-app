/**
 * Custom line-item approval routing, shared by the entity-trigger handler
 * (onServiceLineItemChange) and its regression tests.
 *
 * Two things are deliberately kept out of the handler and made pure here:
 *   1. reading the trigger payload — a migrated entity-trigger automation sends
 *      { event: { type, entity_name, entity_id }, data, old_data }, while a step
 *      passing the trigger explicitly sends { event_type, data, old_data };
 *   2. deciding whether an event warrants an approval alert, and to whom.
 *
 * Reading only `event_type` (and not the legacy `event.type`) made every alert
 * run exit as a no-op, so custom items were submitted for approval and no
 * approver was ever notified.
 */

export const TRACKED_FIELDS = [
  'line_item_name', 'description', 'unit_price', 'quantity', 'total_price',
  'category', 'service_type', 'is_optional', 'is_hidden_from_subcontractor',
];

export const FIELD_LABELS: Record<string, string> = {
  line_item_name: 'Name', description: 'Description', unit_price: 'Unit Price',
  quantity: 'Quantity', total_price: 'Total Price', category: 'Category',
  service_type: 'Service Type', is_optional: 'Optional', is_hidden_from_subcontractor: 'Hidden from Sub',
};

/**
 * Whether this actor may skip custom-line-item approval.
 *
 * The single rule for every path that writes a custom line — the Quote Builder
 * and the AFS change-order save (createAfsAddon) both use it, so a custom item
 * is queued for approval wherever it is placed: only an admin, or a user whose
 * profile carries can_bypass_custom_approval, skips the queue.
 *
 * Editing roles must never bypass. AFS change orders are edited mostly by sales
 * managers, finance and contract admins; treating those roles as bypassers
 * auto-approved every custom item placed on an AFS record (is_custom=true with
 * approval_status 'Approved' and no approver), so none of them ever reached the
 * Approvals queue and the AFS contract could be sent without a review.
 */
export function canBypassCustomApproval(opts: {
  role?: string | null;
  canBypassFlag?: boolean | null;
}): boolean {
  return opts.role === 'admin' || opts.canBypassFlag === true;
}

export interface LineItemEvent {
  eventType: string | null;
  data: any;
  oldData: any;
}

/** Read the entity event from either payload shape the workflows produce. */
export function parseLineItemEvent(body: any): LineItemEvent {
  const trigger = body?.event || body;
  const eventType =
    trigger?.event_type || body?.event_type || trigger?.type || body?.type || null;
  const data = trigger?.data || body?.data || null;
  const oldData = trigger?.old_data || body?.old_data || null;
  return { eventType, data, oldData };
}

/** Tracked fields whose value differs between the old and new record. */
export function diffTrackedFields(data: any, oldData: any): string[] {
  if (!data || !oldData) return [];
  return TRACKED_FIELDS.filter(
    (f) => String(oldData[f] ?? '') !== String(data[f] ?? ''),
  );
}

export type ApprovalAlertKind =
  | 'none'
  | 'approvers'
  | 'consultant_edit'
  | 'consultant_decision';

export interface ApprovalAlertDecision {
  kind: ApprovalAlertKind;
  reason: string;
  changedFields: string[];
  newStatus?: string;
}

/**
 * Who must be alerted for this event:
 *   approvers           — a custom item was submitted as Pending (or re-submitted)
 *   consultant_decision — a custom item was approved or rejected
 *   consultant_edit     — an admin edited a custom item without changing its status
 *   none                — nothing to send (non-custom row, re-save of a decided item,
 *                         self-edit, no tracked change, no consultant on the quote)
 */
export function decideApprovalAlert(opts: {
  eventType: string | null;
  data: any;
  oldData: any;
  actorEmail?: string | null;
  salesRepEmail?: string | null;
}): ApprovalAlertDecision {
  const { eventType, data, oldData, actorEmail, salesRepEmail } = opts;
  const none = (reason: string): ApprovalAlertDecision => ({ kind: 'none', reason, changedFields: [] });

  if (!eventType || !data) return none('no_event');
  if (data.is_custom !== true) return none('not_custom');
  if (!data.quote_id) return none('no_quote');
  // saveQuote's delete-and-recreate pattern carries the decided status on the
  // delete event; alerting on it would re-notify on every save.
  if (eventType === 'delete') return none('delete_event');

  const newStatus: string | undefined = data.approval_status;
  const oldStatus: string | undefined = oldData?.approval_status;
  const changedFields = diffTrackedFields(data, oldData);

  // Edited while its decision stayed the same → tell the consultant who owns it.
  if (eventType === 'update' && newStatus === oldStatus) {
    if (changedFields.length === 0) return none('no_tracked_change');
    if (!salesRepEmail) return none('no_consultant');
    if (actorEmail && actorEmail === salesRepEmail) return none('self_edit');
    return { kind: 'consultant_edit', reason: 'item_edited', changedFields, newStatus };
  }

  // An admin's own save inserts the row already Approved — not a submission.
  if (eventType === 'create' && newStatus !== 'Pending') return none('not_pending_on_create');

  if (newStatus === 'Pending') {
    return { kind: 'approvers', reason: 'awaiting_approval', changedFields, newStatus };
  }
  if (newStatus === 'Approved' || newStatus === 'Rejected') {
    if (!salesRepEmail) return none('no_consultant');
    return { kind: 'consultant_decision', reason: 'decision', changedFields, newStatus };
  }
  return none('no_status');
}