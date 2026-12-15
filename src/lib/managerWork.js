// New UI: the sales manager's "Team today" rules.
//
// A manager's day is the consultants' work seen across all of them, plus what waits on the
// manager. The consultant rules are not repeated here: every lead goes through the same
// doNowItems (src/lib/consultantWork.js) the consultant's own Today page uses, and the
// items are then grouped by consultant.
import { doNowItems, DAY_MS } from '@/lib/consultantWork';

const OPEN_LEAD = new Set(['New', 'In Progress', 'On Hold', 'Pending']);
const toMs = (v) => {
  if (!v) return 0;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
};
const lower = (v) => String(v || '').trim().toLowerCase();

// The columns of the consultant table, and which Do now kinds each one counts.
export const TEAM_COLUMNS = [
  { id: 'follow_up', label: 'Follow-ups', title: 'Follow-ups past their date, not marked done', kinds: ['follow_up'] },
  { id: 'call', label: 'To call', title: 'New leads not contacted, and leads with no call, text or email for 48 hours', kinds: ['new_lead', 'no_contact'] },
  { id: 'book_visit', label: 'Visits to book', title: 'Contacted, no site visit booked a day later', kinds: ['book_visit'] },
  { id: 'write', label: 'Quotes to write', title: 'Site visit done more than a day ago, no quote written', kinds: ['visit_no_quote'] },
  { id: 'send', label: 'Not sent', title: 'Quote written 2+ days ago, not sent to the customer', kinds: ['quote_not_sent'] },
  { id: 'opened', label: 'Not opened', title: 'Quote sent 3+ days ago, the customer has not opened it', kinds: ['not_opened'] },
];

/** The consultant an item belongs to (lower-case email), or '' when the lead has nobody. */
export function itemOwner(item) {
  return lower(item.lead?.assigned_to_email || item.quote?.sales_rep_email);
}

/**
 * The team's Do now list and one row per consultant.
 * `consultants`: [{ email, full_name }] who should get a row even with nothing waiting.
 * Returns { items, rows: [{ email, name, counts: {columnId: n}, total, oldestAt, items }] },
 * rows with the most waiting first, then the longest wait.
 */
export function teamWork({ leads = [], contacts = [], followUps = [], quotes = [], views = {}, consultants = [], now = Date.now() } = {}) {
  const items = doNowItems({ leads, contacts, followUps, quotes, views, now });
  const rows = new Map();
  const row = (email, name) => {
    const key = lower(email);
    if (!rows.has(key)) {
      rows.set(key, { email: key, name: name || '', counts: Object.fromEntries(TEAM_COLUMNS.map((c) => [c.id, 0])), total: 0, oldestAt: 0, items: [] });
    }
    const r = rows.get(key);
    if (!r.name && name) r.name = name;
    return r;
  };
  for (const c of consultants) if (c?.email) row(c.email, c.full_name);
  for (const it of items) {
    const email = itemOwner(it);
    if (!email) continue; // leads with no consultant are counted under "Leads at risk"
    const col = TEAM_COLUMNS.find((c) => c.kinds.includes(it.kind));
    if (!col) continue;
    const r = row(email, it.lead?.assigned_to_name || it.quote?.sales_rep_name);
    r.counts[col.id] += 1;
    r.total += 1;
    r.items.push(it);
    if (it.at && (!r.oldestAt || it.at < r.oldestAt)) r.oldestAt = it.at;
  }
  for (const r of rows.values()) if (!r.name) r.name = r.email; // no name anywhere: show the email
  const list = [...rows.values()].sort((a, b) => b.total - a.total || (a.oldestAt || now) - (b.oldestAt || now) || a.name.localeCompare(b.name));
  return { items, rows: list };
}

/** Whether a consultant is away on a given day, from their Lead Automation settings. */
export function isAway(cfg, day) {
  if (!cfg) return false;
  if (cfg.on_leave === true || cfg.is_active === false) return true;
  if (cfg.leave_start_date) {
    const start = String(cfg.leave_start_date).slice(0, 10);
    const end = cfg.leave_end_date ? String(cfg.leave_end_date).slice(0, 10) : '2999-12-31';
    return day >= start && day <= end;
  }
  return false;
}

/**
 * Leads that can fall through the cracks, which no consultant's own Today shows:
 * { notCalled: [items], unassigned: [leads], away: [{ lead, email }] }.
 */
export function leadsAtRisk({ leads = [], items = [], capacity = [], day = new Date().toISOString().slice(0, 10) } = {}) {
  const awayEmails = new Set(capacity.filter((c) => c.rep_email && isAway(c, day)).map((c) => lower(c.rep_email)));
  const open = leads.filter((l) => OPEN_LEAD.has(l.status));
  return {
    notCalled: items.filter((i) => i.kind === 'new_lead'),
    unassigned: open.filter((l) => !lower(l.assigned_to_email)),
    away: open.filter((l) => awayEmails.has(lower(l.assigned_to_email))).map((lead) => {
      const cfg = capacity.find((c) => lower(c.rep_email) === lower(lead.assigned_to_email));
      return { lead, email: lower(lead.assigned_to_email), reason: cfg?.on_leave === true || (cfg?.leave_start_date && cfg?.is_active !== false) ? 'on leave' : 'switched off in Lead Automation' };
    }),
  };
}

/**
 * What waits on the manager, oldest first: [{ kind, key, at, title, quoteId, quote, detail, to }].
 * `quotesById` resolves the quote of a custom line or a reopen request.
 */
export function waitingOnManager({ pendingQuotes = [], pendingLines = [], reopenRequests = [], soldReviews = [], quotesById = new Map() } = {}) {
  const out = [];
  for (const q of pendingQuotes) {
    out.push({ kind: 'quote_approval', key: `qa:${q.id}`, at: toMs(q.approval_requested_at || q.updated_date || q.created_date), title: 'Quote approval', quote: q, quoteId: q.id, to: `/quote-preview/${q.id}?approve=true` });
  }
  const linesByQuote = new Map();
  for (const l of pendingLines) {
    if (!l.quote_id) continue;
    const g = linesByQuote.get(l.quote_id) || [];
    g.push(l);
    linesByQuote.set(l.quote_id, g);
  }
  for (const [quoteId, lines] of linesByQuote) {
    const at = lines.reduce((m, l) => { const t = toMs(l.created_date); return !m || (t && t < m) ? t : m; }, 0);
    out.push({
      kind: 'custom_line', key: `cl:${quoteId}`, at, title: lines.length > 1 ? `${lines.length} custom lines` : 'Custom line',
      quote: quotesById.get(quoteId) || null, quoteId,
      detail: lines.map((l) => l.line_item_name || l.description).filter(Boolean).slice(0, 2).join(', '),
      to: '/approvals?tab=lines',
    });
  }
  for (const r of reopenRequests) {
    out.push({ kind: 'reopen', key: `ro:${r.id}`, at: toMs(r.created_date), title: 'Reopen request',
      // The request carries its own copy of the quote's number, customer, rep and region.
      quote: quotesById.get(r.quote_id) || { id: r.quote_id, quote_number: r.quote_number, customer_name: r.customer_name, sales_rep_name: r.sales_rep_name, sales_rep_email: r.sales_rep_email, region: r.region }, quoteId: r.quote_id, detail: r.reason || '', to: '/approvals?tab=reactivation-requests' });
  }
  for (const q of soldReviews) {
    out.push({ kind: 'sold_review', key: `sr:${q.id}`, at: toMs(q.sold_review_requested_at || q.updated_date), title: 'Paper-signed sale to check', quote: q, quoteId: q.id, detail: q.sold_review_reason || '', to: `/quote-preview/${q.id}` });
  }
  return out.sort((a, b) => (a.at || Infinity) - (b.at || Infinity));
}

/** Whole days since a time, for the badges. */
export const daysSince = (ms, now = Date.now()) => (ms ? Math.max(0, Math.floor((now - ms) / DAY_MS)) : 0);
