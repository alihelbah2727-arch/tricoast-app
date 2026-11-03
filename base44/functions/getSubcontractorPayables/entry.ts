import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Trades that carry a stored subcontractor price on a service line item.
const TRADE_SCOPES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
// Same $750 trade minimum the Scheduling scope editor and Reporting apply.
const TRADE_MINIMUM = 750;
const MINIMUM_TRADES = ['Plumbing', 'Electrical', 'HVAC'];
// Roles that can open the Finance Hub / Subcontractor Payments views.
const ALLOWED_ROLES = ['admin', 'finance', 'contract_admin', 'data_admin', 'operations_manager'];

const normalizeName = (value) => String(value || '').replace(/\s+/g, ' ').trim();
const nameKey = (value) => normalizeName(value).toLowerCase();

async function readAll(entityApi, filter, sort, pageSize = 500, maxPages = 20) {
  const rows = [];
  let cursor = null;
  for (let page = 0; page < maxPages; page += 1) {
    const result = await entityApi.filter(filter, { sort, limit: pageSize, cursor });
    const items = result?.items || [];
    rows.push(...items);
    if (!result?.has_more || !result?.next_cursor) break;
    cursor = result.next_cursor;
  }
  return rows;
}

// Line items are only read for the sold quotes we actually report on (chunked by
// quote_id) instead of scanning the whole table.
async function readLinesForQuotes(entityApi, quoteIds) {
  const rows = [];
  for (let i = 0; i < quoteIds.length; i += 40) {
    const chunk = quoteIds.slice(i, i + 40);
    const chunkRows = await readAll(entityApi, { quote_id: { $in: chunk } }, '-created_date', 500, 10);
    rows.push(...chunkRows);
  }
  return rows;
}

const emptyTradeTotals = () => TRADE_SCOPES.reduce((acc, trade) => { acc[trade] = 0; return acc; }, {});

function addLineCost(tradeTotalsByQuote, quoteId, line) {
  const prices = line.scope_labour_prices || {};
  const quantity = Number(line.quantity) || 1;
  const hasFee = line.include_management_fee === true;
  if (!tradeTotalsByQuote[quoteId]) tradeTotalsByQuote[quoteId] = emptyTradeTotals();
  const totals = tradeTotalsByQuote[quoteId];
  TRADE_SCOPES.forEach((trade) => {
    const unit = Number(prices[trade]) || 0;
    if (unit <= 0) return;
    const base = unit * quantity;
    totals[trade] += base + (hasFee ? base * 0.25 : 0);
  });
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!ALLOWED_ROLES.includes(user.role) && user.role !== 'user') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const db = base44.asServiceRole.entities;

    const [subcontractors, soldQuotes, soldPaidQuotes] = await Promise.all([
      readAll(db.Subcontractor, { is_active: true }, '-created_date', 500, 4),
      readAll(db.Quote, { status: 'Sold' }, '-created_date', 500, 10),
      readAll(db.Quote, { status: 'Sold Paid in Full' }, '-created_date', 500, 10),
    ]);

    const quotes = [...soldQuotes, ...soldPaidQuotes].filter((q) => q && q.is_active !== false);
    const quoteIds = quotes.map((q) => q.id);

    const [serviceLines, scopeLines] = await Promise.all([
      readLinesForQuotes(db.ServiceLineItem, quoteIds),
      readLinesForQuotes(db.ScopeLineItem, quoteIds),
    ]);

    // Per quote, per trade subcontractor cost — the same pricing the Scheduling
    // scope editor writes, so the amount due matches the scope document.
    const tradeTotalsByQuote = {};
    [...serviceLines, ...scopeLines].forEach((line) => {
      if (line?.quote_id) addLineCost(tradeTotalsByQuote, line.quote_id, line);
    });
    Object.values(tradeTotalsByQuote).forEach((totals) => {
      MINIMUM_TRADES.forEach((trade) => {
        if (totals[trade] > 0 && totals[trade] < TRADE_MINIMUM) totals[trade] = TRADE_MINIMUM;
      });
    });

    const subByName = new Map();
    subcontractors.forEach((sub) => subByName.set(nameKey(sub.name), sub));

    // Trade → contractor: the quote's trade assignment wins; otherwise the
    // assignment saved on the individual scope line items.
    const assignmentByQuote = {};
    serviceLines.forEach((line) => {
      const trade = line?.assigned_contractor_trade;
      const name = normalizeName(line?.assigned_contractor_name);
      if (!line?.quote_id || !trade || !name) return;
      if (!assignmentByQuote[line.quote_id]) assignmentByQuote[line.quote_id] = {};
      if (!assignmentByQuote[line.quote_id][trade]) assignmentByQuote[line.quote_id][trade] = name;
    });

    const grouped = new Map();
    quotes.forEach((quote) => {
      const lineAssignments = assignmentByQuote[quote.id] || {};
      const quoteAssignments = quote.trade_contractors && typeof quote.trade_contractors === 'object'
        ? quote.trade_contractors
        : {};
      const trades = new Set([
        ...Object.keys(quoteAssignments),
        ...Object.keys(lineAssignments),
      ]);
      const tradeTotals = tradeTotalsByQuote[quote.id] || emptyTradeTotals();

      trades.forEach((trade) => {
        const rawName = quoteAssignments[trade] || lineAssignments[trade];
        const name = normalizeName(rawName);
        if (!name) return;
        const sub = subByName.get(nameKey(name));
        if (!sub) return;

        if (!grouped.has(sub.id)) grouped.set(sub.id, { sub, jobs: [] });
        const amount = Number(tradeTotals[trade]) || 0;
        const isPaid = quote.status === 'Sold Paid in Full';
        grouped.get(sub.id).jobs.push({
          quoteId: quote.id,
          quoteNumber: quote.quote_number,
          customerName: quote.customer_name,
          trade,
          amount,
          status: isPaid ? 'Paid' : 'Pending',
          quoteDate: quote.quote_date,
        });
      });
    });

    const rows = [];
    grouped.forEach(({ sub, jobs }) => {
      let totalOwed = 0;
      let totalPaid = 0;
      jobs.forEach((job) => {
        if (job.status === 'Paid') totalPaid += job.amount;
        else totalOwed += job.amount;
      });
      let status = 'Paid';
      if (totalOwed > 0 && totalPaid > 0) status = 'Pending';
      else if (totalOwed > 0 && totalPaid === 0) status = 'Overdue';
      rows.push({
        subcontractorId: sub.id,
        name: sub.name,
        trade: sub.trade,
        email: sub.email,
        phone: sub.phone,
        totalOwed,
        totalPaid,
        status,
        jobCount: jobs.length,
        jobs: jobs.sort((a, b) => b.amount - a.amount),
      });
    });

    rows.sort((a, b) => b.totalOwed - a.totalOwed);

    return Response.json({
      rows,
      readCounts: { quotes: quotes.length, serviceLines: serviceLines.length, scopeLines: scopeLines.length },
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}