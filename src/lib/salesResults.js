// New UI: the numbers on the Sales results page, worked out in one place (pure, unit-tested).
//
// Definitions, in plain words (shown on the page too):
//   Leads in      leads created in the period.
//   Quotes sent   quotes whose last send (last_sent_at) falls in the period.
//   Sold          sold jobs whose sale day falls in the period: the same jobs, amounts and days as
//                 the dashboard and Metrics (lib/useKpiQuotes: active sold jobs, AFS add-ons folded
//                 into their job; lib/insightsData: jobDate, jobRevenue).
//   Sold $        those jobs' amount before tax (jobRevenue).
//   Close rate    of the quotes sent in the period, how many are sold now.
//   Average job   Sold $ ÷ Sold.
//   Pipeline      what has happened since to the leads that came in during the period:
//                 contacted (no longer New), visit booked, quoted, quote sent, sold.

import { leadSourceGroupKey, LEAD_SOURCE_GROUPS } from './leadSourceGroups.js';
import { jobDate, jobRevenue, dayOf } from './insightsData.js';

export const PERIODS = [
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
  { key: 'last30', label: 'Last 30 days' },
  { key: 'quarter', label: 'This quarter' },
  { key: 'last90', label: 'Last 90 days' },
];

const DAY = 86400000;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** { from, to, prevFrom, prevTo } as Date objects; `to` is exclusive (tomorrow 00:00 for "to date" periods). */
export function periodRange(key, now = new Date()) {
  const today = startOfDay(now);
  const tomorrow = new Date(today.getTime() + DAY);
  let from;
  if (key === 'week') { const dow = (today.getDay() + 6) % 7; from = new Date(today.getTime() - dow * DAY); }
  else if (key === 'month') from = new Date(today.getFullYear(), today.getMonth(), 1);
  else if (key === 'quarter') from = new Date(today.getFullYear(), Math.floor(today.getMonth() / 3) * 3, 1);
  else if (key === 'last90') from = new Date(tomorrow.getTime() - 90 * DAY);
  else from = new Date(tomorrow.getTime() - 30 * DAY);
  const len = tomorrow.getTime() - from.getTime();
  // The previous period is the same length just before, so "this month so far" compares with the
  // same number of days of last month's run-up, never a full month against a part month.
  return { from, to: tomorrow, prevFrom: new Date(from.getTime() - len), prevTo: from };
}

// A date with no time is that day here (insightsData.dayOf), never the evening before.
const ms = (v) => { const d = dayOf(v); return d ? d.getTime() : null; };
const inRange = (v, from, to) => { const t = ms(v); return t !== null && t >= from.getTime() && t < to.getTime(); };
const SOLD = new Set(['Sold', 'Sold Paid in Full']);
const SENT_OR_LATER = new Set(['Sent', 'Sold', 'Sold Paid in Full']);
export const isAddOn = (q) => Boolean(q?.parent_quote_id) || q?.renovation_type === 'AFS Add-on';
const soldMs = (q) => { const d = jobDate(q || {}); return d ? d.getTime() : null; };
const live = (q) => q && q.is_deleted !== true;
const lc = (s) => String(s || '').trim().toLowerCase();

function totals({ leads, quotes, soldJobs, from, to }) {
  const leadsIn = leads.filter((l) => inRange(l.created_date, from, to));
  const sent = quotes.filter((q) => live(q) && inRange(q.last_sent_at, from, to));
  const sold = soldJobs.filter((q) => { const t = soldMs(q); return t !== null && t >= from.getTime() && t < to.getTime(); });
  const soldValue = sold.reduce((s, q) => s + jobRevenue(q), 0);
  const sentNowSold = sent.filter((q) => SOLD.has(q.status)).length;
  return {
    leadsIn: leadsIn.length,
    quotesSent: sent.length,
    sold: sold.length,
    soldValue,
    closeRate: sent.length ? sentNowSold / sent.length : null,
    avgJob: sold.length ? soldValue / sold.length : null,
    _leadsIn: leadsIn, _sent: sent, _sold: sold,
  };
}

/** Change from the previous period as a fraction (0.1 = +10%); null when there is nothing to compare. */
export const change = (now, before) => (before ? (now - before) / before : null);

/**
 * @param {object} p
 * @param {Array} p.leads    Lead records (created_date, status, site_visit_date, source, booking_id, assigned_to_email, assigned_to_name, region)
 * @param {Array} p.quotes   Quote records (lead_id, status, last_sent_at, sold_date, customer_signature_date, total, manual_total_override, parent_quote_id, renovation_type, sales_rep_email, sales_rep_name, region, is_deleted)
 * @param {{from: Date, to: Date, prevFrom: Date, prevTo: Date}} p.range
 * @param {Array} [p.soldJobs] the sold jobs as the dashboard reads them (lib/useKpiQuotes). Without
 *                            it, sold main jobs are taken from `quotes`.
 * @param {(region: string) => boolean} [p.inScope]  region filter (the manager's region switch)
 * @param {string} [p.rep]   one consultant's email, or '' for all
 */
export function computeSalesResults({ leads = [], quotes = [], soldJobs, range, inScope = () => true, rep = '' }) {
  const wantRep = lc(rep);
  const L = leads.filter((l) => inScope(l.region) && (!wantRep || lc(l.assigned_to_email) === wantRep));
  const Q = quotes.filter((q) => inScope(q.region) && (!wantRep || lc(q.sales_rep_email) === wantRep));
  const S = (soldJobs || quotes.filter((q) => live(q) && !isAddOn(q) && SOLD.has(q.status)))
    .filter((q) => inScope(q.region) && (!wantRep || lc(q.sales_rep_email) === wantRep));
  const now = totals({ leads: L, quotes: Q, soldJobs: S, from: range.from, to: range.to });
  const before = totals({ leads: L, quotes: Q, soldJobs: S, from: range.prevFrom, to: range.prevTo });

  // Pipeline for the leads that came in during the period.
  const quotesByLead = new Map();
  for (const q of Q) { if (!live(q) || !q.lead_id) continue; if (!quotesByLead.has(q.lead_id)) quotesByLead.set(q.lead_id, []); quotesByLead.get(q.lead_id).push(q); }
  const stageOf = (l) => {
    const qs = quotesByLead.get(l.id) || [];
    return {
      contacted: l.status && l.status !== 'New',
      visit: Boolean(l.site_visit_date),
      quoted: qs.length > 0,
      sent: qs.some((q) => SENT_OR_LATER.has(q.status) || q.last_sent_at),
      sold: l.status === 'Sold' || qs.some((q) => SOLD.has(q.status)),
    };
  };
  const stages = now._leadsIn.map(stageOf);
  const count = (k) => stages.filter((s) => s[k]).length;
  const pipeline = [
    { key: 'in', label: 'Leads in', n: now.leadsIn },
    { key: 'contacted', label: 'Contacted', n: count('contacted') },
    { key: 'visit', label: 'Visit booked', n: count('visit') },
    { key: 'quoted', label: 'Quoted', n: count('quoted') },
    { key: 'sent', label: 'Quote sent', n: count('sent') },
    { key: 'sold', label: 'Sold', n: count('sold') },
  ];

  // By consultant: leads given to them, quotes they sent, jobs they sold, in the period.
  const reps = new Map();
  const row = (email, name) => {
    const k = lc(email) || '(none)';
    if (!reps.has(k)) reps.set(k, { email: k, name: name || email || 'Not assigned', leadsIn: 0, quotesSent: 0, sentNowSold: 0, sold: 0, soldValue: 0, daysToClose: [] });
    const r = reps.get(k); if (name && (!r.name || r.name === r.email || r.name === 'Not assigned')) r.name = name;
    return r;
  };
  for (const l of now._leadsIn) row(l.assigned_to_email, l.assigned_to_name).leadsIn += 1;
  for (const q of now._sent) { const r = row(q.sales_rep_email, q.sales_rep_name); r.quotesSent += 1; if (SOLD.has(q.status)) r.sentNowSold += 1; }
  const leadById = new Map(L.map((l) => [l.id, l]));
  for (const q of now._sold) {
    const r = row(q.sales_rep_email, q.sales_rep_name); r.sold += 1; r.soldValue += jobRevenue(q);
    const lead = leadById.get(q.lead_id); const a = ms(lead?.created_date); const b = soldMs(q);
    if (a !== null && b !== null && b >= a) r.daysToClose.push((b - a) / DAY);
  }
  const byConsultant = [...reps.values()].map((r) => ({
    email: r.email, name: r.name, leadsIn: r.leadsIn, quotesSent: r.quotesSent, sold: r.sold, soldValue: r.soldValue,
    closeRate: r.quotesSent ? r.sentNowSold / r.quotesSent : null,
    daysToClose: r.daysToClose.length ? Math.round(r.daysToClose.sort((x, y) => x - y)[Math.floor(r.daysToClose.length / 2)]) : null,
  })).sort((a, b) => b.soldValue - a.soldValue || b.sold - a.sold || b.leadsIn - a.leadsIn);

  // By lead source: the leads that came in, and what became of them.
  const bySourceMap = new Map(LEAD_SOURCE_GROUPS.map((g) => [g.key, { key: g.key, label: g.label, leadsIn: 0, visit: 0, sent: 0, sold: 0 }]));
  now._leadsIn.forEach((l, i) => {
    const g = bySourceMap.get(leadSourceGroupKey(l)); const s = stages[i];
    g.leadsIn += 1; if (s.visit) g.visit += 1; if (s.sent) g.sent += 1; if (s.sold) g.sold += 1;
  });
  const bySource = [...bySourceMap.values()].filter((g) => g.leadsIn > 0)
    .map((g) => ({ ...g, soldRate: g.leadsIn ? g.sold / g.leadsIn : null }))
    .sort((a, b) => b.leadsIn - a.leadsIn);

  const strip = ({ _leadsIn, _sent, _sold, ...rest }) => rest;
  return { now: strip(now), before: strip(before), pipeline, byConsultant, bySource };
}
