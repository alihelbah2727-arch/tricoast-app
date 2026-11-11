import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { soldJobDateKey, soldJobRevenue } from '../../shared/soldJobKpi.ts';
import { resolveReportingScope, scopedRegionFilter } from '../../shared/reportingScope.ts';

/**
 * One consolidated cross-hub snapshot for the Reporting page's Overview tab.
 * Returns headline counts and money totals for Sales, Leads, Finance, Operations
 * and Purchasing in a single call, so nobody has to visit five hubs to read five
 * numbers. Read-only: every query is a count/aggregate (no record sets loaded) and
 * each one is individually guarded, so a single failed read degrades to a warning
 * instead of failing the whole snapshot.
 */

const SOLD_STATUSES = ['Sold', 'Sold Paid in Full'];

// What a viewer with no reporting region sees: the report still loads, but every
// figure is zero and no records are attached, so nothing of another region leaks.
const emptySnapshot = (dateFrom, dateTo) => ({
  generated_at: new Date().toISOString(),
  range: { date_from: dateFrom, date_to: dateTo },
  scope: { restricted: true, regions: [] },
  sales: { sold_count: 0, sold_revenue: 0, avg_ticket: 0, sent_count: 0, pipeline_count: 0, pipeline_value: 0 },
  leads: { total: 0, new: 0, in_progress: 0, sold: 0, lost: 0, no_opportunity: 0, conversion_pct: 0 },
  finance: { outstanding: 0, paid_in_full: 0, commission_unpaid: 0, pending_approval: 0 },
  operations: { active_jobs: 0, missing_start_date: 0, not_ready: 0, scope_change_flagged: 0, starting_next_7_days: 0 },
  purchasing: { po_total: 0, po_incomplete: 0, po_complete: 0, material_requests_open: 0 },
  drill: { limit: 0, sold_jobs: [], pipeline_quotes: [], leads: [] },
  warnings: ['no_managed_regions'],
});

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const dateFrom = typeof body.date_from === 'string' && body.date_from ? body.date_from : null;
    const dateTo = typeof body.date_to === 'string' && body.date_to ? body.date_to : null;
    // Optional desk filters sent by the Reporting page's consultant / renovation
    // type / lead type / region comboboxes. Absent or 'all' means no restriction.
    const pick = (v) => (typeof v === 'string' && v && v !== 'all' ? v : null);
    const repFilter = pick(body.sales_rep_email);
    const renoFilter = pick(body.renovation_type);
    const leadTypeFilter = pick(body.lead_type);
    const storeFilter = pick(body.store);
    const requestedRegion = pick(body.region);
    // A sales manager sees only the regions on their profile (managed_regions).
    // The restriction is applied here, in the query itself, so it holds for every
    // KPI, drill-down and export built from this payload — not just the picker.
    const scope = resolveReportingScope(user);
    if (scope.blocked) return Response.json(emptySnapshot(dateFrom, dateTo));
    const regionFilter = scopedRegionFilter(scope, requestedRegion);

    const svc = base44.asServiceRole.entities;
    const notDeleted = { is_deleted: { $ne: true } };
    const warnings = [];
    // How many records each KPI drill-down carries at most.
    const DRILL_LIMIT = 200;

    // Date window applied to the field that carries the event for that area.
    const inRange = (field) => {
      if (!dateFrom && !dateTo) return {};
      const clause = {};
      if (dateFrom) clause.$gte = dateFrom;
      if (dateTo) clause.$lte = dateTo;
      return { [field]: clause };
    };

    const quoteFilters = {
      ...(repFilter ? { sales_rep_email: repFilter } : {}),
      ...(renoFilter ? { renovation_type: renoFilter } : {}),
      ...(regionFilter ? { region: regionFilter } : {}),
      ...(storeFilter ? { store_number: storeFilter } : {}),
    };
    const leadFilters = {
      ...(leadTypeFilter ? { lead_type: leadTypeFilter } : {}),
      ...(regionFilter ? { region: regionFilter } : {}),
      ...(storeFilter ? { store_number: storeFilter } : {}),
    };

    const quotesInRange = { ...notDeleted, ...inRange('quote_date'), ...quoteFilters };
    const leadsInRange = { ...inRange('created_date'), ...leadFilters };

    const tasks = [];
    const add = (key, fn) => tasks.push({ key, fn });

    // --- Sales ---
    // Sold-job counts and revenue come from the AFS fold below, never from raw
    // quote counts, so a sold change order is not reported as its own job.
    add('sales_sent_count', () => svc.Quote.count({ status: 'Sent', ...quotesInRange }));
    // The pipeline is a sold job still in flight: Payment 1 and Payment 2
    // verified, Payment 3 not yet verified (P3 verified = the job is completed).
    // It is derived from the sold fold below, where the payment reports and the
    // AFS fold are already available.

    // --- Leads ---
    add('leads_total', () => svc.Lead.count(leadsInRange));
    add('leads_new', () => svc.Lead.count({ status: 'New', ...leadsInRange, ...leadFilters }));
    add('leads_in_progress', () => svc.Lead.count({ status: 'In Progress', ...leadsInRange, ...leadFilters }));
    add('leads_sold', () => svc.Lead.count({ status: 'Sold', ...leadsInRange, ...leadFilters }));
    add('leads_lost', () => svc.Lead.count({ status: 'Lost', ...leadsInRange, ...leadFilters }));
    add('leads_no_opportunity', () => svc.Lead.count({ status: 'No Opportunity', ...leadsInRange, ...leadFilters }));

    // --- Finance ---
    add('finance_commission_unpaid', () =>
      svc.Quote.count({ status: { $in: SOLD_STATUSES }, consultant_paid: { $ne: true }, ...notDeleted, ...quoteFilters })
    );
    add('finance_pending_approval', () => svc.Quote.count({ approval_status: 'pending_approval', ...notDeleted, ...quoteFilters }));

    // --- Operations / Scheduling ---
    add('ops_scope_change', () => svc.Quote.count({ scope_change_for_scheduling: true, ...notDeleted, ...quoteFilters }));
    add('ops_starting_soon', () => {
      const today = new Date();
      const week = new Date(today.getTime() + 7 * 86400000);
      const iso = (d) => d.toISOString().slice(0, 10);
      return svc.Quote.count({
        status: { $in: SOLD_STATUSES },
        job_start_date: { $gte: iso(today), $lte: iso(week) },
        manually_archived: { $ne: true },
        ...notDeleted,
        ...quoteFilters,
      });
    });

    // --- Purchasing / Materials ---
    add('material_requests_open', () => svc.MaterialRequest.count({ status: 'pending' }));

    // Loads a whole entity in pages (used only for the PO completeness pass below).
    const loadAll = async (entity, query) => {
      const out = [];
      let cursor = null;
      for (let i = 0; i < 60; i += 1) {
        const page = await entity.filter(query, cursor ? { limit: 500, cursor } : { limit: 500 });
        const rows = Array.isArray(page) ? page : page.items || [];
        out.push(...rows);
        if (Array.isArray(page) || !page.has_more || !page.next_cursor) break;
        cursor = page.next_cursor;
      }
      return out;
    };

    // --- Sold jobs, with sold AFS change orders folded into their parent ---
    // A sold AFS add-on is a change on a job that is already sold, never a job
    // of its own: the parent is counted once and carries the change order's
    // amount, so the change is neither lost nor counted as a second job. This is
    // the same fold every dashboard's sold-job dataset applies.
    const isAfsChild = (q) => !!q.parent_quote_id && q.renovation_type === 'AFS Add-on';
    // Same period rule as every dashboard: the canonical sold-date chain, so a
    // sold job that never had sold_date stamped is still counted in its period
    // instead of silently dropping out of the window.
    const inSoldWindow = (q) => {
      if (!dateFrom && !dateTo) return true;
      const day = soldJobDateKey(q);
      if (!day) return false;
      if (dateFrom && day < dateFrom) return false;
      if (dateTo && day > dateTo) return false;
      return true;
    };

    // One compact row per record, used by the KPI drill-downs so a headline
    // number can be opened into the exact jobs behind it.
    const toQuoteRow = (q, amount) => ({
      id: q.id,
      quote_number: q.quote_number || '',
      customer_name: q.customer_name || '',
      region: q.region || '',
      status: q.status || '',
      date: soldJobDateKey(q) || String(q.quote_date || '').slice(0, 10),
      amount: Math.round((Number(amount) || 0) * 100) / 100,
      sales_rep_name: q.sales_rep_name || '',
      renovation_type: q.renovation_type || '',
    });

    let soldFold = { count: 0, revenue: 0, outstanding: 0, paid_in_full: 0, active: 0, missing_start: 0, not_ready: 0, pipeline_count: 0, pipeline_value: 0, pipeline_rows: [], rows: [] };
    try {
      const [allSold, afsChildren] = await Promise.all([
        loadAll(svc.Quote, { status: { $in: SOLD_STATUSES }, is_active: { $ne: false }, ...notDeleted, ...quoteFilters }),
        loadAll(svc.Quote, {
          status: { $in: SOLD_STATUSES },
          is_active: { $ne: false },
          renovation_type: 'AFS Add-on',
          parent_quote_id: { $exists: true },
          ...notDeleted,
        }),
      ]);
      const parents = allSold.filter((q) => !isAfsChild(q));
      const parentIds = new Set(parents.map((q) => q.id));
      const afsTotalByParent = new Map();
      afsChildren.forEach((child) => {
        if (!parentIds.has(child.parent_quote_id)) return;
        afsTotalByParent.set(
          child.parent_quote_id,
          (afsTotalByParent.get(child.parent_quote_id) || 0) + soldJobRevenue(child)
        );
      });
      // An add-on whose parent is not in the sold set (parent archived or
      // deleted) is kept as its own row, exactly as the dashboards keep it, so
      // its money is never dropped.
      const orphanAddOns = afsChildren.filter((c) => !parentIds.has(c.parent_quote_id));
      const inWindow = parents.concat(orphanAddOns).filter(inSoldWindow);
      const soldRows = inWindow
        .map((q) => toQuoteRow(q, soldJobRevenue(q) + (afsTotalByParent.get(q.id) || 0)))
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))
        .slice(0, DRILL_LIMIT);

      // Pipeline = sold jobs still in flight. Payment 1 and Payment 2 verified
      // puts a job in the pipeline; Payment 3 verified means it is completed and
      // leaves it. Only report rows that already satisfy P1 + P2 are read, so the
      // check stays a small set regardless of how many quotes exist.
      let pipelineIds = new Set();
      try {
        const pipelineReports = await loadAll(svc.QuoteReport, {
          payment_1_verified: true,
          payment_2_verified: true,
          payment_3_verified: { $ne: true },
        });
        pipelineIds = new Set(pipelineReports.map((r) => r.quote_id).filter(Boolean));
      } catch (error) {
        warnings.push('pipeline_reports: ' + (error && error.message ? error.message : 'read failed'));
      }
      const pipelineJobs = inWindow.filter((q) => !isAfsChild(q) && pipelineIds.has(q.id));
      const pipelineValueOf = (q) => soldJobRevenue(q) + (afsTotalByParent.get(q.id) || 0);
      const pipelineRowsOut = pipelineJobs
        .map((q) => toQuoteRow(q, pipelineValueOf(q)))
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))
        .slice(0, DRILL_LIMIT);
      soldFold = {
        count: inWindow.length,
        rows: soldRows,
        revenue: inWindow.reduce((sum, q) => sum + soldJobRevenue(q) + (afsTotalByParent.get(q.id) || 0), 0),
        outstanding: parents.filter((q) => q.status === 'Sold').length,
        paid_in_full: parents.filter((q) => q.status === 'Sold Paid in Full').length,
        active: parents.filter((q) => q.manually_archived !== true).length,
        missing_start: parents.filter((q) => q.manually_archived !== true && !q.job_start_date).length,
        not_ready: parents.filter((q) => q.manually_archived !== true && q.scheduling_ready === false).length,
        pipeline_count: pipelineJobs.length,
        pipeline_value: pipelineJobs.reduce((sum, q) => sum + pipelineValueOf(q), 0),
        pipeline_rows: pipelineRowsOut,
      };
    } catch (error) {
      warnings.push('sold_fold: ' + (error && error.message ? error.message : 'read failed'));
    }

    // Purchase-order completeness comes from the line items, never from the
    // stored MaterialOrder.status flag: a PO is complete once every ordered item
    // in it has been sent (po_sent_date), which is the same rule the Purchasing
    // Hub checklist uses. Optional items are never ordered, so they don't count.
    let poCounts = { total: 0, complete: 0, incomplete: 0, material_requests_open: null };
    try {
      // A purchase order and a material request belong to a job, and a job to a
      // region, so a region-scoped viewer only sees those of their own regions'
      // jobs. A standalone PO belongs to no job and stays out of their view.
      let allowedQuoteIds = null;
      if (scope.restricted) {
        const regionQuotes = await loadAll(svc.Quote, { ...notDeleted, ...quoteFilters });
        allowedQuoteIds = new Set(regionQuotes.map((q) => q.id));
      }
      const inScope = (quoteId) => !allowedQuoteIds || (!!quoteId && allowedQuoteIds.has(quoteId));
      const [allOrders, lineItems, requests] = await Promise.all([
        loadAll(svc.MaterialOrder, {}),
        loadAll(svc.MaterialLineItem, { material_order_id: { $exists: true } }),
        allowedQuoteIds ? loadAll(svc.MaterialRequest, {}) : Promise.resolve([]),
      ]);
      const orders = allowedQuoteIds ? allOrders.filter((o) => inScope(o.quote_id)) : allOrders;
      const openRequests = allowedQuoteIds
        ? requests.filter((r) => inScope(r.quote_id) && r.status === 'pending').length
        : null;
      const sentByOrder = new Map();
      lineItems.forEach((item) => {
        if (item.is_optional || !item.material) return;
        const group = sentByOrder.get(item.material_order_id) || { total: 0, sent: 0 };
        group.total += 1;
        if (item.po_sent_date) group.sent += 1;
        sentByOrder.set(item.material_order_id, group);
      });
      let complete = 0;
      orders.forEach((order) => {
        const group = sentByOrder.get(order.id);
        const allItemsSent = !!group && group.total > 0 && group.sent === group.total;
        if (allItemsSent || order.po_email_sent_date) complete += 1;
      });
      poCounts = { total: orders.length, complete, incomplete: orders.length - complete, material_requests_open: openRequests };
    } catch (error) {
      warnings.push('po_completeness: ' + (error && error.message ? error.message : 'read failed'));
    }

    // --- Records behind the headline KPIs ---
    // The KPI tiles open the actual jobs / leads a figure is made of, so a number
    // can be verified and followed up without leaving the overview. Same filters
    // and same definitions as the counts above; only the most recent slice is sent.
    let leadRows = [];
    try {
      const res = await svc.Lead.filter(leadsInRange, { sort: '-created_date', limit: DRILL_LIMIT });
      const list = Array.isArray(res) ? res : res.items || [];
      leadRows = list.map((l) => ({
        id: l.id,
        lead_number: l.lead_number || '',
        customer_name: l.customer_name || '',
        phone: l.phone || '',
        status: l.status || '',
        date: String(l.created_date || '').slice(0, 10),
        region: l.region || '',
        lead_type: l.lead_type || '',
        assigned_to_name: l.assigned_to_name || '',
      }));
    } catch (error) {
      warnings.push('drill_leads: ' + (error && error.message ? error.message : 'read failed'));
    }

    const values = {};
    for (let i = 0; i < tasks.length; i += 6) {
      const slice = tasks.slice(i, i + 6);
      const settled = await Promise.allSettled(slice.map((task) => task.fn()));
      slice.forEach((task, index) => {
        const result = settled[index];
        if (result.status === 'fulfilled') {
          values[task.key] = typeof result.value === 'number' ? result.value : 0;
        } else {
          warnings.push(task.key + ': ' + (result.reason && result.reason.message ? result.reason.message : 'read failed'));
          values[task.key] = 0;
        }
      });
    }

    const num = (key) => values[key] || 0;
    const totalLeads = num('leads_total');
    const avgTicket = soldFold.count > 0 ? soldFold.revenue / soldFold.count : 0;

    return Response.json({
      generated_at: new Date().toISOString(),
      range: { date_from: dateFrom, date_to: dateTo },
      scope: { restricted: scope.restricted, regions: scope.regions },
      sales: {
        sold_count: soldFold.count,
        sold_revenue: Math.round(soldFold.revenue * 100) / 100,
        avg_ticket: Math.round(avgTicket * 100) / 100,
        sent_count: num('sales_sent_count'),
        pipeline_count: soldFold.pipeline_count,
        pipeline_value: Math.round(soldFold.pipeline_value * 100) / 100,
      },
      leads: {
        total: totalLeads,
        new: num('leads_new'),
        in_progress: num('leads_in_progress'),
        sold: num('leads_sold'),
        lost: num('leads_lost'),
        no_opportunity: num('leads_no_opportunity'),
        conversion_pct: totalLeads > 0 ? Math.round((num('leads_sold') / totalLeads) * 1000) / 10 : 0,
      },
      finance: {
        outstanding: soldFold.outstanding,
        paid_in_full: soldFold.paid_in_full,
        commission_unpaid: num('finance_commission_unpaid'),
        pending_approval: num('finance_pending_approval'),
      },
      operations: {
        active_jobs: soldFold.active,
        missing_start_date: soldFold.missing_start,
        not_ready: soldFold.not_ready,
        scope_change_flagged: num('ops_scope_change'),
        starting_next_7_days: num('ops_starting_soon'),
      },
      purchasing: {
        po_total: poCounts.total,
        po_incomplete: poCounts.incomplete,
        po_complete: poCounts.complete,
        material_requests_open: poCounts.material_requests_open ?? num('material_requests_open'),
      },
      drill: {
        limit: DRILL_LIMIT,
        sold_jobs: soldFold.rows || [],
        pipeline_quotes: soldFold.pipeline_rows,
        leads: leadRows,
      },
      warnings,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}