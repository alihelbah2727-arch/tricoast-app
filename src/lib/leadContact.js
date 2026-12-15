// New UI: one set of rules for "was the customer contacted?", used by the activity
// panel on a lead and by the "leads need attention" list.
//
// Works on the records the app already has. Nothing is rewritten:
//  - A call logged before outcomes existed has no `call_outcome`. Its outcome is read from
//    its note when the note says so plainly ("left message", "no answer"); otherwise it is
//    shown as a call with no outcome recorded and still counts as contact, as it always did.
//  - A follow-up logged before "done" existed counts as dealt with when the customer was
//    contacted on or after its date.
//  - Old "note" entries stay notes. New staff-to-staff messages are `team_note`.

/** Things done towards the customer. Any of these counts as the lead being worked. */
export const CONTACT_TYPES = ['phone_call', 'text', 'email'];

export const CALL_OUTCOMES = [
  { key: 'spoke', label: 'Spoke to them' },
  { key: 'message', label: 'Left a message' },
  { key: 'no_answer', label: 'No answer' },
];
const OUTCOME_LABEL = Object.fromEntries(CALL_OUTCOMES.map((o) => [o.key, o.label]));

const toMs = (v) => {
  if (!v) return 0;
  const s = String(v);
  // Base44 writes times without a zone; they are UTC.
  const t = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) || s.length <= 10 ? s : `${s}Z`).getTime();
  return Number.isNaN(t) ? 0 : t;
};
export const activityTime = (a) => toMs(a?.created_date);

const MESSAGE = /\b(l\/?v?m|vm|voice ?mail|left (a )?(voice ?)?(message|msg|mail))\b/i;
const NO_ANSWER = /\b(no answer|did ?n.?t (answer|pick up)|not answering|no pick ?up|mailbox (is )?full|rang out|unreachable)\b/i;

/** { key, label, guessed } for a call, or null when it is not a call. */
export function callOutcome(a) {
  if (a?.type !== 'phone_call') return null;
  if (a.call_outcome && OUTCOME_LABEL[a.call_outcome]) return { key: a.call_outcome, label: OUTCOME_LABEL[a.call_outcome], guessed: false };
  const note = String(a.notes || '').slice(0, 400);
  if (MESSAGE.test(note)) return { key: 'message', label: OUTCOME_LABEL.message, guessed: true };
  if (NO_ANSWER.test(note)) return { key: 'no_answer', label: OUTCOME_LABEL.no_answer, guessed: true };
  return { key: 'unknown', label: 'Outcome not recorded', guessed: false };
}

/** A call, text or email towards the customer (whatever came of it). */
export const isContact = (a) => CONTACT_TYPES.includes(a?.type);

/** The customer was actually reached: a call that connected. Old calls with no outcome count. */
export function reachedCustomer(a) {
  const o = callOutcome(a);
  return Boolean(o && (o.key === 'spoke' || o.key === 'unknown'));
}

/** Short label for one entry in the list. */
export function activityLabel(a) {
  switch (a?.type) {
    case 'phone_call': { const o = callOutcome(a); return o.key === 'unknown' ? 'Called' : `Called · ${o.label}`; }
    case 'text': return 'Texted';
    case 'email': return 'Email sent';
    case 'follow_up': return 'Follow-up';
    case 'team_note': return a.title && /emailed/i.test(a.title) ? a.title : 'Team note';
    case 'site_visit': return a.title || 'Site visit';
    case 'note': return 'Note';
    case 'status_change': return 'Status changed';
    case 'reassignment': return 'Reassigned';
    case 'material_shopping': return 'Materials shopping';
    default: return a?.title || 'Activity';
  }
}

/** Newest contact entry, or null. */
export function lastContact(activities = []) {
  let best = null;
  for (const a of activities) if (isContact(a) && (!best || activityTime(a) > activityTime(best))) best = a;
  return best;
}

/**
 * When the lead was last worked. Counts: a call, text or email to the customer, a quote sent,
 * a site visit that has taken place, a message in the lead's conversation, and the lead
 * arriving. It does NOT count the record merely being saved (the old rule used updated_date,
 * so editing any field made a neglected lead look looked-after).
 */
export function lastWorkedMs(lead, lastContactMs = 0, quoteSentMs = 0, now = Date.now()) {
  const conversation = Array.isArray(lead?.conversation) ? lead.conversation.reduce((m, x) => Math.max(m, toMs(x.timestamp)), 0) : 0;
  const visit = toMs(lead?.site_visit_date ? `${String(lead.site_visit_date).slice(0, 10)}T12:00:00` : null);
  const visitDone = visit && visit <= now ? visit : 0;
  return Math.max(lastContactMs || 0, quoteSentMs || 0, visitDone, conversation, toMs(lead?.date_lead_captured), toMs(lead?.created_date));
}

export const STALE_MS = 48 * 60 * 60 * 1000;
const OPEN = new Set(['New', 'In Progress', 'On Hold', 'Pending']);

/** lead id → newest time a quote on it was sent to the customer. */
export function quoteSentByLead(quotes = []) {
  const out = {};
  for (const q of quotes) {
    const t = toMs(q.last_sent_at);
    if (q.lead_id && t > (out[q.lead_id] || 0)) out[q.lead_id] = t;
  }
  return out;
}

/**
 * Open leads nobody has worked for 48 hours: [{ lead, lastActivity }], longest-waiting first.
 * A lead with a site visit still to come is not stale: the next step is booked.
 * maxAgeMs drops leads untouched for longer than that (the app closes those by itself).
 */
export function staleLeads(leads = [], activities = [], quotes = [], { maxAgeMs = Infinity, now = Date.now() } = {}) {
  const contact = lastContactByLead(activities);
  const sent = quoteSentByLead(quotes);
  const out = [];
  for (const lead of leads) {
    if (!OPEN.has(lead.status)) continue;
    const visit = toMs(lead.site_visit_date ? `${String(lead.site_visit_date).slice(0, 10)}T23:59:59` : null);
    if (visit > now) continue;
    const lastActivity = lastWorkedMs(lead, contact[lead.id], sent[lead.id], now);
    if (!lastActivity) continue;
    const age = now - lastActivity;
    if (age > STALE_MS && age <= maxAgeMs) out.push({ lead, lastActivity });
  }
  return out.sort((a, b) => a.lastActivity - b.lastActivity);
}

/** lead id → time of its newest contact entry. */
export function lastContactByLead(activities = []) {
  const out = {};
  for (const a of activities) {
    if (!a.lead_id || !isContact(a)) continue;
    const t = activityTime(a);
    if (t > (out[a.lead_id] || 0)) out[a.lead_id] = t;
  }
  return out;
}

/** 'done' | 'closed' (customer contacted on or after its date) | 'overdue' | 'due' */
export function followUpState(a, activities = [], now = Date.now()) {
  if (a?.type !== 'follow_up') return null;
  if (a.completed_at) return 'done';
  const due = toMs(a.follow_up_date ? `${String(a.follow_up_date).slice(0, 10)}T00:00:00` : null);
  if (!due) return 'due';
  if (activities.some((x) => isContact(x) && activityTime(x) >= due)) return 'closed';
  const endOfDue = due + 24 * 3600 * 1000;
  return now > endOfDue ? 'overdue' : 'due';
}
