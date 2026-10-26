/**
 * Server-side reads for the Dashboard Daily Briefing.
 *
 * The briefing used to pull up to 2,000 full Quote records (plus 500 leads and
 * 300 material orders) and derive every figure in the browser. Totals are now
 * counted and summed by the server, and each drill-down list asks only for the
 * fields its sheet actually renders.
 */
import { addDays } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { fetchAllRecords } from '@/lib/kpiFetch';

export const SOLD_STATUSES = ['Sold', 'Sold Paid in Full'];
const STALE_EXCLUDED_STATUSES = ['Sold', 'Lost', 'No Opportunity'];

// Only the fields BriefingItemsSheet renders for each entity.
const QUOTE_LIST_FIELDS = ['id', 'created_date', 'customer_name', 'quote_number', 'status', 'total', 'sales_rep_name', 'renovation_type', 'region', 'quote_date', 'commission_override_by_finance'];
const LEAD_LIST_FIELDS = ['id', 'customer_name', 'lead_number', 'status', 'assigned_to_name', 'region', 'renovation_type', 'site_visit_date'];
const ORDER_LIST_FIELDS = ['id', 'customer_name', 'order_number', 'status', 'delivery_date'];

const QUOTE_LIST_MAX = 2000;
const ORDER_LIST_MAX = 300;

export const EMPTY_BRIEFING_STATS = {
  soldThisWeek: 0, weekRevenue: 0, pendingQuotes: 0, newQuotes: 0, totalSold: 0,
  siteVisitsToday: 0, newLeadsToday: 0, staleLeads: 0, pendingApprovals: 0,
  incompletePOs: 0, deliveriesToday: 0, flaggedQuotes: 0,
};

export const EMPTY_BRIEFING_LISTS = {
  soldThisWeek: [], pendingQuotes: [], newQuotes: [], soldTotal: [],
  siteVisitsToday: [], newLeadsToday: [], staleLeads: [],
  incompletePOs: [], deliveriesToday: [], approvals: [], flaggedQuotes: [],
};

const pad = (n) => String(n).padStart(2, '0');
const localDateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfLocalDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const aggRows = (result) => (Array.isArray(result) ? result : (result?.rows || []));

/**
 * The briefing's day/week windows, in the same terms the browser-side filters
 * used: a local Monday-to-Monday week and the local calendar day.
 */
export function briefingBounds(now = new Date()) {
  const weekStart = startOfLocalDay(now);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7)); // back to Monday
  const nextMonday = addDays(weekStart, 7);
  const todayStart = startOfLocalDay(now);
  return {
    weekStartDate: localDateStr(weekStart),
    nextMondayDate: localDateStr(nextMonday),
    weekStartIso: weekStart.toISOString(),
    nextMondayIso: nextMonday.toISOString(),
    todayDate: localDateStr(now),
    todayStartIso: todayStart.toISOString(),
    tomorrowStartIso: addDays(todayStart, 1).toISOString(),
    // differenceInDays(now, updated) > 7 counts eight full days — kept as it was.
    staleCutoffIso: new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000).toISOString(),
  };
}

/** Filter fragments, each already carrying the sales rep's own scope when needed. */
function briefingFilters(user, roles, b) {
  return {
    quoteScope: roles.isSalesRep ? { sales_rep_email: user.email } : {},
    leadScope: roles.isSalesRep ? { assigned_to_email: user.email } : {},
    soldThisWeek: {
      status: { $in: SOLD_STATUSES },
      $or: [
        { sold_date: { $gte: b.weekStartDate, $lt: b.nextMondayDate } },
        { sold_date: { $in: [null, ''] }, customer_signature_date: { $gte: b.weekStartIso, $lt: b.nextMondayIso } },
      ],
    },
    pendingQuotes: { status: { $in: ['Pending', 'Sent'] } },
    newQuotes: { status: 'New' },
    soldTotal: { is_active: { $ne: false }, status: { $in: SOLD_STATUSES } },
    flaggedQuotes: { documentation_status: 'flagged' },
    approvals: { approval_status: 'pending_approval' },
    siteVisitsToday: { site_visit_date: b.todayDate },
    newLeadsToday: { created_date: { $gte: b.todayStartIso, $lt: b.tomorrowStartIso } },
    staleLeads: { updated_date: { $lt: b.staleCutoffIso }, status: { $nin: STALE_EXCLUDED_STATUSES } },
    incompletePOs: { status: 'Incomplete' },
    deliveriesToday: { delivery_date: b.todayDate, materials_arrived_date: { $in: [null, ''] } },
  };
}

/** KPI totals, counted and summed by the server. */
export async function loadBriefingTotals({ user, roles }) {
  const bounds = briefingBounds();
  const f = briefingFilters(user, roles, bounds);
  const quoteCount = (query) => base44.entities.Quote.count({ ...f.quoteScope, ...query });
  const leadCount = (query) => (roles.canSeeLeads
    ? base44.entities.Lead.count({ ...f.leadScope, ...query })
    : Promise.resolve(0));

  const soldWeekQuery = { ...f.quoteScope, ...f.soldThisWeek };

  const [
    soldSubtotalAgg, soldTotalAgg, pendingQuotes, newQuotes, totalSold, flaggedQuotes,
    siteVisitsToday, newLeadsToday, staleLeads, incompletePOs, deliveriesToday, pendingApprovals,
  ] = await Promise.all([
    base44.entities.Quote.aggregate({ query: soldWeekQuery, groupBy: 'status', sum: 'subtotal' }),
    base44.entities.Quote.aggregate({ query: soldWeekQuery, groupBy: 'status', sum: 'total' }),
    quoteCount(f.pendingQuotes),
    quoteCount(f.newQuotes),
    quoteCount(f.soldTotal),
    quoteCount(f.flaggedQuotes),
    leadCount(f.siteVisitsToday),
    leadCount(f.newLeadsToday),
    leadCount(f.staleLeads),
    roles.canSeeOrders ? base44.entities.MaterialOrder.count(f.incompletePOs) : Promise.resolve(0),
    roles.canSeeOrders ? base44.entities.MaterialOrder.count(f.deliveriesToday) : Promise.resolve(0),
    roles.canSeeApprovals ? base44.entities.Quote.count(f.approvals) : Promise.resolve(0),
  ]);

  const subtotalRows = aggRows(soldSubtotalAgg);
  const totalRows = aggRows(soldTotalAgg);

  return {
    soldThisWeek: subtotalRows.reduce((s, r) => s + (r.count || 0), 0),
    // Revenue is `subtotal` with `total` as the fallback, exactly as before.
    weekRevenue: subtotalRows.reduce((s, r) => s + (r.sum_subtotal || 0), 0)
      || totalRows.reduce((s, r) => s + (r.sum_total || 0), 0),
    pendingQuotes,
    newQuotes,
    totalSold,
    flaggedQuotes,
    siteVisitsToday,
    newLeadsToday,
    staleLeads,
    incompletePOs,
    deliveriesToday,
    pendingApprovals,
  };
}

/** The drill-down lists behind each KPI card and alert, with only the fields shown. */
export async function loadBriefingLists({ user, roles }) {
  const bounds = briefingBounds();
  const f = briefingFilters(user, roles, bounds);

  const quoteList = (query) => fetchAllRecords('Quote', { ...f.quoteScope, ...query }, {
    sort: '-created_date', maxRecords: QUOTE_LIST_MAX, fields: QUOTE_LIST_FIELDS,
  }).then((r) => r.items);

  const leadList = (query) => (roles.canSeeLeads
    ? fetchAllRecords('Lead', { ...f.leadScope, ...query }, {
      sort: '-created_date', maxRecords: roles.isSalesRep ? 300 : 500, fields: LEAD_LIST_FIELDS,
    }).then((r) => r.items)
    : Promise.resolve([]));

  const orderList = (query) => (roles.canSeeOrders
    ? fetchAllRecords('MaterialOrder', query, {
      sort: '-created_date', maxRecords: ORDER_LIST_MAX, fields: ORDER_LIST_FIELDS,
    }).then((r) => r.items)
    : Promise.resolve([]));

  const [
    soldThisWeek, pendingQuotes, newQuotes, soldTotal, flaggedQuotes, approvals,
    siteVisitsToday, newLeadsToday, staleLeads, incompletePOs, deliveriesToday,
  ] = await Promise.all([
    quoteList(f.soldThisWeek),
    quoteList(f.pendingQuotes),
    quoteList(f.newQuotes),
    quoteList(f.soldTotal),
    quoteList(f.flaggedQuotes),
    roles.canSeeApprovals ? quoteList(f.approvals) : Promise.resolve([]),
    leadList(f.siteVisitsToday),
    leadList(f.newLeadsToday),
    leadList(f.staleLeads),
    orderList(f.incompletePOs),
    orderList(f.deliveriesToday),
  ]);

  return {
    soldThisWeek, pendingQuotes, newQuotes, soldTotal, flaggedQuotes, approvals,
    siteVisitsToday, newLeadsToday, staleLeads, incompletePOs, deliveriesToday,
  };
}