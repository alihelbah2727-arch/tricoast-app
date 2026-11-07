import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { loadOpenPipeline, filterPipelineQuotes, summarizeOpenPipeline } from '../../shared/openPipeline.ts';

/**
 * One consolidated cross-hub snapshot for the Reporting page's Overview tab.
 * Returns headline counts and money totals for Sales, Leads, Finance, Operations
 * and Purchasing in a single call, so nobody has to visit five hubs to read five
 * numbers. Read-only: every query is a count/aggregate (no record sets loaded) and
 * each one is individually guarded, so a single failed read degrades to a warning
 * instead of failing the whole snapshot.
 */

const SOLD_STATUSES = ['Sold', 'Sold Paid in Full'];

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
    const regionFilter = pick(body.region);

    const svc = base44.asServiceRole.entities;
    const notDeleted = { is_deleted: { $ne: true } };
    const warnings = [];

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
    };
    const leadFilters = {
      ...(leadTypeFilter ? { lead_type: leadTypeFilter } : {}),
      ...(regionFilter ? { region: regionFilter } : {}),
    };

    const soldInRange = { status: { $in: SOLD_STATUSES }, ...notDeleted, ...inRange('sold_date'), ...quoteFilters };
    const quotesInRange = { ...notDeleted, ...inRange('quote_date'), ...quoteFilters };
    const leadsInRange = { ...inRange('created_date'), ...leadFilters };

    const tasks = [];
    const add = (key, fn) => tasks.push({ key, fn });

    // --- Sales ---
    add('sales_sold_count', () => svc.Quote.count(soldInRange));
    add('sales_sold_revenue', async () => {
      const res = await svc.Quote.aggregate({ query: soldInRange, sum: ['total'] });
      return (res && res.rows && res.rows[0] && res.rows[0].sum_total) || 0;
    });
    add('sales_sent_count', () => svc.Quote.count({ status: 'Sent', ...quotesInRange }));

    // --- Leads ---
    add('leads_total', () => svc.Lead.count(leadsInRange));
    add('leads_new', () => svc.Lead.count({ status: 'New', ...leadsInRange, ...leadFilters }));
    add('leads_in_progress', () => svc.Lead.count({ status: 'In Progress', ...leadsInRange, ...leadFilters }));
    add('leads_sold', () => svc.Lead.count({ status: 'Sold', ...leadsInRange, ...leadFilters }));
    add('leads_lost', () => svc.Lead.count({ status: 'Lost', ...leadsInRange, ...leadFilters }));
    add('leads_no_opportunity', () => svc.Lead.count({ status: 'No Opportunity', ...leadsInRange, ...leadFilters }));

    // --- Finance ---
    add('finance_outstanding', () => svc.Quote.count({ status: 'Sold', ...notDeleted, ...quoteFilters }));
    add('finance_paid_in_full', () => svc.Quote.count({ status: 'Sold Paid in Full', ...notDeleted, ...quoteFilters }));
    add('finance_commission_unpaid', () =>
      svc.Quote.count({ status: { $in: SOLD_STATUSES }, consultant_paid: { $ne: true }, ...notDeleted, ...quoteFilters })
    );
    add('finance_pending_approval', () => svc.Quote.count({ approval_status: 'pending_approval', ...notDeleted, ...quoteFilters }));

    // --- Operations / Scheduling ---
    add('ops_active_jobs', () =>
      svc.Quote.count({ status: { $in: SOLD_STATUSES }, manually_archived: { $ne: true }, ...notDeleted, ...quoteFilters })
    );
    add('ops_missing_start', () =>
      svc.Quote.count({ status: { $in: SOLD_STATUSES }, job_start_date: { $exists: false }, manually_archived: { $ne: true }, ...notDeleted, ...quoteFilters })
    );
    add('ops_not_ready', () =>
      svc.Quote.count({ status: { $in: SOLD_STATUSES }, scheduling_ready: false, manually_archived: { $ne: true }, ...notDeleted, ...quoteFilters })
    );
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

    // Purchase-order completeness comes from the line items, never from the
    // stored MaterialOrder.status flag: a PO is complete once every ordered item
    // in it has been sent (po_sent_date), which is the same rule the Purchasing
    // Hub checklist uses. Optional items are never ordered, so they don't count.
    let poCounts = { total: 0, complete: 0, incomplete: 0 };
    try {
      const [orders, lineItems] = await Promise.all([
        loadAll(svc.MaterialOrder, {}),
        loadAll(svc.MaterialLineItem, { material_order_id: { $exists: true } }),
      ]);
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
      poCounts = { total: orders.length, complete, incomplete: orders.length - complete };
    } catch (error) {
      warnings.push('po_completeness: ' + (error && error.message ? error.message : 'read failed'));
    }

    // Open Pipeline comes from the one central rule set (openPipeline.ts) that
    // the Sales Dashboard drill-down also uses: active, non-archived quotes in
    // an open status with a real positive value, AFS add-ons consolidated under
    // their parent job, and the date filter on quote CREATION date.
    let pipeline = { value: 0, count: 0 };
    try {
      const loaded = await loadOpenPipeline(svc.Quote, {});
      pipeline = summarizeOpenPipeline(
        filterPipelineQuotes(loaded.quotes, {
          dateFrom,
          dateTo,
          salesRepEmail: repFilter,
          renovationType: renoFilter,
          region: regionFilter,
        })
      );
    } catch (error) {
      warnings.push('open_pipeline: ' + (error && error.message ? error.message : 'read failed'));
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
    const avgTicket = num('sales_sold_count') > 0 ? num('sales_sold_revenue') / num('sales_sold_count') : 0;

    return Response.json({
      generated_at: new Date().toISOString(),
      range: { date_from: dateFrom, date_to: dateTo },
      sales: {
        sold_count: num('sales_sold_count'),
        sold_revenue: Math.round(num('sales_sold_revenue') * 100) / 100,
        avg_ticket: Math.round(avgTicket * 100) / 100,
        sent_count: num('sales_sent_count'),
        pipeline_count: pipeline.count,
        pipeline_value: pipeline.value,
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
        outstanding: num('finance_outstanding'),
        paid_in_full: num('finance_paid_in_full'),
        commission_unpaid: num('finance_commission_unpaid'),
        pending_approval: num('finance_pending_approval'),
      },
      operations: {
        active_jobs: num('ops_active_jobs'),
        missing_start_date: num('ops_missing_start'),
        not_ready: num('ops_not_ready'),
        scope_change_flagged: num('ops_scope_change'),
        starting_next_7_days: num('ops_starting_soon'),
      },
      purchasing: {
        po_total: poCounts.total,
        po_incomplete: poCounts.incomplete,
        po_complete: poCounts.complete,
        material_requests_open: num('material_requests_open'),
      },
      warnings,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}