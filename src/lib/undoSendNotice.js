/**
 * Which waiting send the Undo Send notice is allowed to show — and when a notice
 * the sender already closed has to stay closed.
 *
 * The notice is only a view of one pending ScheduledEmail record, so two rules
 * decide whether a record may be adopted: it has to be the signed-in user's own
 * send, of a kind this bar is responsible for, and it must not be one the sender
 * has already closed with Done or X. The dismissed ids are remembered for the
 * session (module state, so they survive re-mounts while the sender navigates),
 * which is what stops a closed notice coming back on the next render.
 */
const dismissedIds = new Set();

/** Remember that the sender closed this notice, so it can never reappear. */
export function dismissNotice(id) {
  if (id) dismissedIds.add(id);
}

export function isNoticeDismissed(id) {
  return !!id && dismissedIds.has(id);
}

/**
 * The waiting send this bar should show, or null. `rows` may be a plain array or a
 * paged result ({ items }); `ownEmail` is the signed-in user's address.
 */
export function pickWaitingSend(rows, { excludeKinds = [], ownEmail = '' } = {}) {
  const items = Array.isArray(rows) ? rows : (rows?.items || []);
  const mine = String(ownEmail || '').toLowerCase();
  return items.find((row) => (
    row?.id
    && !isNoticeDismissed(row.id)
    && !excludeKinds.includes(row.kind)
    && String(row.sent_by_email || '').toLowerCase() === mine
  )) || null;
}