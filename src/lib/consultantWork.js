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
import { staleLeads, followUpState } from '@/lib/leadContact';

export const DAY_MS = 24 * 3600 * 1000;
export const VISIT_NO_QUOTE_DAYS = 1;
export const SENT_NOT_OPENED_DAYS = 3;
export const STALE_MAX_AGE_MS = 30 * DAY_MS; // the Leads page uses the same cut-off

const OPEN_LEAD = new Set(['New', 'In Progress', 'On Hold', 'Pending']);
const toMs = (v) => {
  if (!v) return 0;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
};
const dayMs = (d) => toMs(d ? `${String(d).slice(0, 10)}T12:00:00` : null);
const usableQuote = (q) => q && q.is_deleted !== true && q.is_active !== false && !['Cancelled', 'Merged'].includes(q.status);

/**
 * The "Do now" list: [{ kind, key, at, lead?, quote?, activity?, notification? }],
 * the item waiting longest first. `at` is when it became due.
 */
export function doNowItems({
  leads = [], followUps = [], contacts = [], quotes = [], views = {}, replies = [], now = Date.now(),
} = {}) {
  const items = [];
  const leadById = new Map(leads.map((l) => [l.id, l]));

  // 1. Follow-ups past their date
  for (const a of followUps) {
    if (followUpState(a, contacts.filter((c) => c.lead_id === a.lead_id)) !== 'overdue') continue;
    const lead = leadById.get(a.lead_id);
    if (!lead) continue;
    items.push({ kind: 'follow_up', key: `f:${a.id}`, at: dayMs(a.follow_up_date), lead, activity: a });
  }
  const hasFollowUp = new Set(items.map((i) => i.lead.id));

  // 2. Open leads not worked for 48 hours (a lead with its own overdue follow-up is listed once)
  for (const { lead, lastActivity } of staleLeads(leads, contacts, quotes, { maxAgeMs: STALE_MAX_AGE_MS })) {
    if (hasFollowUp.has(lead.id)) continue;
    const neverContacted = !contacts.some((c) => c.lead_id === lead.id);
    items.push({ kind: neverContacted && lead.status === 'New' ? 'new_lead' : 'no_contact', key: `s:${lead.id}`, at: lastActivity, lead });
  }

  // 3. Visit done, no quote written
  const quotedLeads = new Set(quotes.filter(usableQuote).map((q) => q.lead_id).filter(Boolean));
  for (const lead of leads) {
    if (!OPEN_LEAD.has(lead.status) || quotedLeads.has(lead.id)) continue;
    const visit = dayMs(lead.site_visit_date);
    if (!visit || now - visit < VISIT_NO_QUOTE_DAYS * DAY_MS) continue;
    if (now - visit > STALE_MAX_AGE_MS) continue;
    items.push({ kind: 'visit_no_quote', key: `v:${lead.id}`, at: visit, lead });
  }

  // 4. Sent, not opened
  for (const q of quotes) {
    if (!usableQuote(q) || q.status !== 'Sent') continue;
    const sent = toMs(q.last_sent_at);
    if (!sent || now - sent < SENT_NOT_OPENED_DAYS * DAY_MS) continue;
    if ((views[q.id]?.quoteViews || 0) + (views[q.id]?.contractOpens || 0) > 0) continue;
    items.push({ kind: 'not_opened', key: `q:${q.id}`, at: sent, quote: q, lead: leadById.get(q.lead_id) || null });
  }

  // 5. Customer replies not yet read
  for (const n of replies) {
    if (n.read) continue;
    items.push({ kind: 'customer_reply', key: `r:${n.id}`, at: toMs(n.created_date), notification: n, quote: quotes.find((q) => q.id === n.quote_id) || null });
  }

  return items.sort((a, b) => (a.at || now) - (b.at || now));
}

/** Plain words for an item: { title, detail }. */
export function describeItem(item, now = Date.now()) {
  const days = item.at ? Math.max(0, Math.floor((now - item.at) / DAY_MS)) : 0;
  const ago = days === 0 ? 'today' : days === 1 ? '1 day' : `${days} days`;
  switch (item.kind) {
    case 'follow_up': return { title: 'Follow-up overdue', detail: `was due ${days === 0 ? 'today' : `${ago} ago`}${item.activity?.description ? ` · "${item.activity.description}"` : ''}` };
    case 'new_lead': return { title: 'New lead, not contacted yet', detail: `came in ${ago} ago` };
    case 'no_contact': return { title: 'No contact with the customer', detail: `last worked ${ago} ago` };
    case 'visit_no_quote': return { title: 'Visit done, no quote yet', detail: `visited ${ago} ago` };
    case 'not_opened': return { title: 'Quote sent, not opened', detail: `sent ${ago} ago` };
    case 'customer_reply': return { title: 'Customer replied', detail: item.notification?.message ? String(item.notification.message).slice(0, 90) : 'on their quote' };
    default: return { title: item.kind, detail: '' };
  }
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
