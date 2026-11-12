/**
 * Draft of a generated construction schedule, kept per job and per user while the
 * Schedule Job/Scopes dialog is open. The dialog unmounts when it closes, so the
 * generated task list and every edit made to it (names, dates, days, time frames,
 * subcontractors, added tasks) are mirrored here and restored on the next open.
 *
 * A draft is only valid for the start date it was generated against: moving the
 * job's start date invalidates it, so the stored projectStart is compared before
 * restoring. Saving the schedule clears the draft.
 */

const KEY_PREFIX = 'sched-tpl-draft';

function draftKey(quoteId, email) {
  return `${KEY_PREFIX}:${quoteId}:${email || 'anon'}`;
}

export function readTemplateDraft(quoteId, email) {
  if (!quoteId) return null;
  try {
    const raw = localStorage.getItem(draftKey(quoteId, email));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveTemplateDraft(quoteId, email, draft) {
  if (!quoteId) return;
  try {
    localStorage.setItem(draftKey(quoteId, email), JSON.stringify(draft));
  } catch {
    /* best-effort draft cache */
  }
}

export function clearTemplateDraft(quoteId, email) {
  if (!quoteId) return;
  try {
    localStorage.removeItem(draftKey(quoteId, email));
  } catch {
    /* best-effort draft cache */
  }
}