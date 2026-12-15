// New UI: the consultant's "what needs doing" rules, in one place.
//
// Used by the Today page (the "Do now" list) and meant to be used by the Leads
// and Quotes pages, so every screen agrees on what needs attention.
//
// Rules agreed with the owner on 2026-12-13:
//   1. a follow-up past its date and not done
//   2. an open lead nobody has worked for 48 hours (staleLeads in leadContact.js)
//   3. a site visit done more than a day ago with no quote written
//   4. a quote sent more than 3 days ago that the customer has not opened
//   5. a customer reply that has not been read
// Added 2026-12-13 at the owner's request:
//   6. a lead that has been contacted but still has no site visit booked a day later ("Book a site visit")
//   7. a lead whose quote is written but has not been sent 2 days later ("Quote written, not sent").
//      Found while checking "No contact": on the live copy every such lead had its visit and
//      2-3 draft quotes; the step waiting was sending the quote, not calling.
// Each lead is listed once, with the step that comes first in its life: quote not sent,
// visit with no quote, book the visit, new lead, no contact. Follow-ups and customer replies
// are always listed. Every lead item carries `facts` (tries, last contact, visit, quotes) for the detail line.
import { checkBackLater } from './closingReasons.js';
import { staleLeads, followUpState, lastWorkedMs, quoteSentByLead, activityLabel, activityTime, isContact } from '@/lib/leadContact';

export const DAY_MS = 24 * 3600 * 1000;
export const VISIT_NO_QUOTE_DAYS = 1;
export const SENT_NOT_OPENED_DAYS = 3;
export const STALE_MAX_AGE_MS = 30 * DAY_MS; // the Leads page uses the same cut-off
export const BOOK_VISIT_DAYS = 1;
export const UNSENT_QUOTE_DAYS = 2;

const OPEN_LEAD = new Set(['New', 'In Progress', 'On Hold', 'Pending']);
const toMs = (v) => {
  if (!v) return 0;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
};
const dayMs = (d) => toMs(d ? `${String(d).slice(0, 10)}T12:00:00` : null);
const usableQuote = (q) => q && q.is_deleted !== true && q.is_active !== false && !['Cancelled', 'Merged'].includes(q.status);
const SENT = new Set(['Sent', 'Sold', 'Sold Paid in Full']);
const wasSent = (q) => SENT.has(q.status) || !!q.last_sent_at;

// Lists grouped by lead id, built once per list (the same list object is reused across calls).
// Before, every lead scanned every contact and quote: about 350 ms per redraw for a sales manager.
const byLeadCache = new WeakMap();
function byLead(list) {
  let m = byLeadCache.get(list);
  if (!m) {
    m = new Map();
    for (const x of list) {
      if (!x?.lead_id) continue;
      const a = m.get(x.lead_id);
      if (a) a.push(x); else m.set(x.lead_id, [x]);
    }
    byLeadCache.set(list, m);
  }
  return m;
}
const NONE = [];

/** What is known about one lead, for the detail line: tries, last contact, visit, quotes. */
export function leadFacts(lead, contacts = [], quotes = [], now = Date.now()) {
  const mine = (byLead(contacts).get(lead.id) || NONE).filter(isContact);
  const last = mine.reduce((b, c) => (!b || activityTime(c) > activityTime(b) ? c : b), null);
  const qs = (byLead(quotes).get(lead.id) || NONE).filter(usableQuote);
  const visit = lead.site_visit_date ? String(lead.site_visit_date).slice(0, 10) : '';
  const sentAt = qs.reduce((m, q) => Math.max(m, toMs(q.last_sent_at)), 0);
  return {
    tries: mine.length,
    last: last ? { label: activityLabel(last), at: activityTime(last) } : null,
    visit,
    visitDone: !!visit && dayMs(visit) <= now,
    drafts: qs.filter((q) => !wasSent(q)),
    sentAt,
    source: lead.source || '',
  };
}

/**
 * The "Do now" list: [{ kind, key, at, lead?, quote?, activity?, notification? }],
 * the item waiting longest first. `at` is when it became due.
 */
/** Closed lead statuses. New UI (owner, 2026-12-14, O29): left out of Needs attention. */
export const CLOSED_LEAD = new Set(['Lost', 'No Opportunity', 'Cancelled']);
/** Whether a work item belongs to a closed lead (Lost, No Opportunity, Cancelled). */
export const isClosedItem = (item) => Boolean(item?.lead && CLOSED_LEAD.has(item.lead.status));
/**
 * Why a work item is set aside: 'closed' (closed lead), 'later' (On Hold / Pending lead whose
 * check-back date is still ahead, owner 2026-12-14), or '' (it needs attention).
 */
export function setAsideOf(item, now = Date.now()) {
  if (isClosedItem(item)) return 'closed';
  if (item?.lead && checkBackLater(item.lead, new Date(now).toISOString().slice(0, 10))) return 'later';
  return '';
}

/**
 * includeSetAside: also return items that are set aside (closed leads, and On Hold / Pending
 * leads before their check-back date). The Leads page shows them behind their own filters;
 * Today and Team today leave them out (the default).
 */
export function doNowItems({
  leads = [], followUps = [], contacts = [], quotes = [], views = {}, replies = [], now = Date.now(), includeSetAside = false,
} = {}) {
  const items = [];
  const leadById = new Map(leads.map((l) => [l.id, l]));

  // 1. Follow-ups past their date
  for (const a of followUps) {
    if (followUpState(a, byLead(contacts).get(a.lead_id) || NONE, now) !== 'overdue') continue;
    const lead = leadById.get(a.lead_id);
    if (!lead) continue;
    items.push({ kind: 'follow_up', key: `f:${a.id}`, at: dayMs(a.follow_up_date), lead, activity: a });
  }
  const hasFollowUp = new Set(items.map((i) => i.lead.id));
  const listed = new Set(hasFollowUp); // one item per lead
  const facts = (lead) => leadFacts(lead, contacts, quotes, now);
  const add = (kind, lead, at, extra = {}) => {
    if (listed.has(lead.id)) return;
    listed.add(lead.id);
    items.push({ kind, key: `${kind}:${lead.id}`, at, lead, facts: facts(lead), ...extra });
  };
  const open = leads.filter((l) => OPEN_LEAD.has(l.status));
  const usableByLead = {};
  for (const q of quotes) if (q.lead_id && usableQuote(q)) (usableByLead[q.lead_id] = usableByLead[q.lead_id] || []).push(q);

  // 4. Sent, not opened
  for (const q of quotes) {
    if (!usableQuote(q) || q.status !== 'Sent') continue;
    const sent = toMs(q.last_sent_at);
    if (!sent || now - sent < SENT_NOT_OPENED_DAYS * DAY_MS) continue;
    if ((views[q.id]?.quoteViews || 0) + (views[q.id]?.contractOpens || 0) > 0) continue;
    items.push({ kind: 'not_opened', key: `q:${q.id}`, at: sent, quote: q, lead: leadById.get(q.lead_id) || null });
    if (q.lead_id) listed.add(q.lead_id); // the lead is not listed again as "no contact"
  }

  // 7. Quote written, not sent: open lead, quotes on it, none sent, the newest written 2+ days ago
  for (const lead of open) {
    const qs = usableByLead[lead.id] || [];
    if (!qs.length || qs.some(wasSent)) continue;
    const newest = qs.reduce((b, q) => (toMs(q.created_date) > toMs(b.created_date) ? q : b), qs[0]);
    const at = toMs(newest.created_date);
    if (!at || now - at < UNSENT_QUOTE_DAYS * DAY_MS || now - at > STALE_MAX_AGE_MS) continue;
    add('quote_not_sent', lead, at, { quote: newest });
  }

  // 3. Visit done, no quote written
  for (const lead of open) {
    if (usableByLead[lead.id]) continue;
    const visit = dayMs(lead.site_visit_date);
    if (!visit || now - visit < VISIT_NO_QUOTE_DAYS * DAY_MS) continue;
    if (now - visit > STALE_MAX_AGE_MS) continue;
    add('visit_no_quote', lead, visit);
  }

  // 6. Book a site visit: contacted (or past New), no visit date, no quote, a day since it was last worked
  const sentBy = quoteSentByLead(quotes);
  const contactedIds = new Set(contacts.filter(isContact).map((c) => c.lead_id));
  for (const lead of open) {
    if (lead.site_visit_date || usableByLead[lead.id]) continue;
    if (!contactedIds.has(lead.id) && lead.status === 'New') continue; // not called yet: that is "new lead"
    const lastContactMs = (byLead(contacts).get(lead.id) || NONE).filter(isContact).reduce((m, c) => Math.max(m, activityTime(c)), 0);
    const at = lastWorkedMs(lead, lastContactMs, sentBy[lead.id], now);
    // A day after the last call / text / email; with none logged, the usual 48 hours.
    const wait = lastContactMs ? BOOK_VISIT_DAYS * DAY_MS : 2 * DAY_MS;
    if (!at || now - at < wait || now - at > STALE_MAX_AGE_MS) continue;
    add('book_visit', lead, at);
  }

  // 2. Open leads not worked for 48 hours, not already listed above
  for (const { lead, lastActivity } of staleLeads(leads, contacts, quotes, { maxAgeMs: STALE_MAX_AGE_MS, now })) {
    const neverContacted = !contactedIds.has(lead.id);
    add(neverContacted && lead.status === 'New' ? 'new_lead' : 'no_contact', lead, lastActivity);
  }

  // 5. Customer replies not yet read
  for (const n of replies) {
    if (n.read) continue;
    items.push({ kind: 'customer_reply', key: `r:${n.id}`, at: toMs(n.created_date), notification: n, quote: quotes.find((q) => q.id === n.quote_id) || null });
  }

  const kept = includeSetAside ? items : items.filter((i) => !setAsideOf(i, now));
  return kept.sort((a, b) => (a.at || now) - (b.at || now));
}

const agoText = (ms, now) => {
  const d = Math.max(0, Math.floor((now - ms) / DAY_MS));
  return d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};
const shortDate = (ymdOrMs) => {
  const t = typeof ymdOrMs === 'number' ? ymdOrMs : dayMs(ymdOrMs);
  return t ? new Date(t).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' }) : '';
};
/** "last: Called · No answer, 3 days ago (2 tries)" or "no call, text or email in 30 days". */
export function contactText(f, now = Date.now()) {
  if (!f) return '';
  if (!f.last) return 'no call, text or email logged in 30 days';
  return `last: ${f.last.label}, ${agoText(f.last.at, now)}${f.tries > 1 ? ` (${f.tries} tries in 30 days)` : ''}`;
}

/** Plain words for an item: { title, detail }. */
export function describeItem(item, now = Date.now()) {
  // How long it has waited is shown as a badge (waitingDays), so the detail gives dates instead.
  const on = item.at ? shortDate(item.at) : '';
  const f = item.facts;
  const parts = (...xs) => xs.filter(Boolean).join(' · ');
  switch (item.kind) {
    case 'quote_not_sent': return {
      title: 'Quote written, not sent',
      detail: parts(
        f?.visitDone ? `visited ${shortDate(f.visit)}` : '',
        f?.drafts?.length > 1 ? `${f.drafts.length} drafts, none sent` : `written ${on}, not sent`,
        contactText(f, now),
      ),
    };
    case 'book_visit': return {
      title: 'Book a site visit',
      detail: parts('no visit booked', contactText(f, now), f?.source ? `from ${f.source}` : ''),
    };
    case 'new_lead': return { title: 'New lead, not contacted yet', detail: parts(`came in ${on}`, f?.source ? `from ${f.source}` : '') };
    case 'no_contact': return {
      title: 'No contact with the customer',
      detail: parts(
        `last worked ${on}`,
        f?.sentAt ? `quote sent ${shortDate(f.sentAt)}` : f?.visitDone ? `visited ${shortDate(f.visit)}` : '',
        !f?.sentAt && f?.drafts?.length ? `${f.drafts.length} draft${f.drafts.length > 1 ? 's' : ''} never sent` : '',
        contactText(f, now),
      ),
    };
    case 'follow_up': return { title: 'Follow-up overdue', detail: `was due ${on}${item.activity?.description ? ` · "${item.activity.description}"` : ''}` };
    case 'visit_no_quote': return { title: 'Visit done, no quote yet', detail: `visited ${on}` };
    case 'not_opened': return { title: 'Quote sent, not opened', detail: `sent ${on}` };
    case 'customer_reply': return { title: 'Customer replied', detail: item.notification?.message ? String(item.notification.message).slice(0, 90) : 'on their quote' };
    default: return { title: item.kind, detail: '' };
  }
}

// What the day count on each item counts from.
const WAIT_SINCE = {
  follow_up: 'the follow-up date',
  new_lead: 'the lead came in',
  no_contact: 'the lead was last worked',
  visit_no_quote: 'the site visit',
  quote_not_sent: 'the newest draft was written',
  book_visit: 'the lead was last worked',
  not_opened: 'the quote was sent',
  customer_reply: 'the customer replied',
};

/** How long an item has been waiting: { days, label, title, level } (level: 'new' | 'week' | 'old'). */
export function waitingDays(item, now = Date.now()) {
  const days = item?.at ? Math.max(0, Math.floor((now - item.at) / DAY_MS)) : 0;
  return {
    days,
    label: days === 0 ? 'today' : days === 1 ? '1 day' : `${days} days`,
    title: `${days === 0 ? 'Today' : `${days} day${days === 1 ? '' : 's'}`} since ${WAIT_SINCE[item?.kind] || 'it came up'}`,
    level: days >= 14 ? 'old' : days >= 7 ? 'week' : 'new',
  };
}

/** Site visits on a given day, earliest first. */
export function visitsOn(leads = [], dateStr) {
  return leads
    .filter((l) => l.site_visit_date && String(l.site_visit_date).slice(0, 10) === dateStr && !['Lost', 'No Opportunity'].includes(l.status))
    .sort((a, b) => String(a.site_visit_start_time || '99').localeCompare(String(b.site_visit_start_time || '99')));
}

const SHORT = {
  follow_up: 'Follow-up overdue',
  new_lead: 'Call: new lead',
  no_contact: 'Call: no contact',
  visit_no_quote: 'Write the quote',
  quote_not_sent: 'Send the quote',
  book_visit: 'Book a site visit',
  not_opened: 'Quote not opened',
  customer_reply: 'Customer replied',
};

/**
 * The next step for one lead, in a few words: { text, urgent, at? }.
 * A "Do now" item wins; otherwise it follows where the lead stands.
 * `items` is the output of doNowItems for the same leads.
 */
export function nextStepByLead(leads = [], quotes = [], items = [], now = Date.now()) {
  const out = {};
  for (const it of items) {
    const id = it.lead?.id || it.quote?.lead_id;
    if (id && !out[id]) out[id] = { text: SHORT[it.kind] || it.kind, urgent: true, kind: it.kind };
  }
  const byLead = {};
  for (const q of quotes) if (q.lead_id && usableQuote(q)) (byLead[q.lead_id] = byLead[q.lead_id] || []).push(q);
  const today = new Date(now).toISOString().slice(0, 10);
  for (const lead of leads) {
    if (out[lead.id]) continue;
    const qs = byLead[lead.id] || [];
    const visit = lead.site_visit_date ? String(lead.site_visit_date).slice(0, 10) : '';
    if (lead.status === 'Sold' || qs.some((q) => ['Sold', 'Sold Paid in Full'].includes(q.status))) out[lead.id] = { text: 'Sold', urgent: false };
    else if (['Lost', 'No Opportunity', 'Cancelled'].includes(lead.status)) out[lead.id] = { text: 'Closed', urgent: false };
    else if (visit && visit >= today) out[lead.id] = { text: visit === today ? 'Visit today' : `Visit ${visit.slice(5).replace('-', '/')}`, urgent: false, kind: 'visit' };
    else if (qs.some((q) => q.status === 'Sent')) out[lead.id] = { text: 'Waiting on customer', urgent: false };
    else if (qs.some((q) => ['New', 'Pending'].includes(q.status))) out[lead.id] = { text: 'Send the quote', urgent: false };
    else if (!visit) out[lead.id] = { text: 'Book a site visit', urgent: false };
    else out[lead.id] = { text: '—', urgent: false };
  }
  return out;
}
