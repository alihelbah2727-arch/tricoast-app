import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import {
  TRADE_SCOPES, normalizeName, nameKey,
  emptyTradeTotals, addLineCost, applyTradeMinimums, taxInfoForQuote, effectiveTotal, resolveRootJobId,
} from '../../shared/subcontractorTradeCost.ts';

// Roles that can open the Finance Hub / Subcontractor Payments views.
const ALLOWED_ROLES = ['admin', 'finance', 'contract_admin', 'data_admin', 'operations_manager'];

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

// Label an add-on the same way the Quotes dashboard does: AFS price-after-signing,
// credit-back contract, or a regular add-on contract.
function addOnLabel(quote) {
  if (quote.renovation_type === 'AFS Add-on') return 'AFS';
  if ((Number(quote.service_total) || 0) < 0) return 'Credit';
  return 'Add-on';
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

    // Inactive subcontractors stay in the ledger: deactivating a company must never
    // hide money it is still owed or has already been paid. Each row carries its
    // is_active flag so the Finance views can badge it and filter it out of active
    // totals, while archived companies (removed from the directory) drop off.
    const [allSubcontractors, soldQuotes, soldPaidQuotes] = await Promise.all([
      readAll(db.Subcontractor, {}, '-created_date', 500, 4),
      readAll(db.Quote, { status: 'Sold' }, '-created_date', 500, 10),
      readAll(db.Quote, { status: 'Sold Paid in Full' }, '-created_date', 500, 10),
    ]);

    const quotes = [...soldQuotes, ...soldPaidQuotes]
      .filter((q) => q && q.is_active !== false && q.is_deleted !== true && q.status !== 'Merged');
    const quoteIds = quotes.map((q) => q.id);
    const quoteById = new Map(quotes.map((q) => [q.id, q]));

    // AFS add-ons, credit-backs and add-on contracts roll into the main job they
    // were raised against, so every figure below is measured on the OVERALL job
    // (main contract + its add-ons, net of credit-backs) instead of per document.
    // Nested add-ons (an add-on raised against an add-on) walk up to the true main job.
    const jobIdByQuote = new Map();
    quotes.forEach((q) => jobIdByQuote.set(q.id, resolveRootJobId(q, quoteById)));

    const jobQuotes = new Map();
    quotes.forEach((q) => {
      const jobId = jobIdByQuote.get(q.id);
      if (!jobQuotes.has(jobId)) jobQuotes.set(jobId, []);
      jobQuotes.get(jobId).push(q);
    });

    const [serviceLines, scopeLines, payouts, paymentReports] = await Promise.all([
      readLinesForQuotes(db.ServiceLineItem, quoteIds),
      readLinesForQuotes(db.ScopeLineItem, quoteIds),
      readLinesForQuotes(db.SubcontractorPayout, quoteIds),
      readLinesForQuotes(db.QuoteReport, quoteIds),
    ]);

    // A job is payable once its second customer payment is verified. The flag
    // lives on the QuoteReport, so collect every quote whose P2 is confirmed.
    const p2VerifiedQuoteIds = new Set();
    paymentReports.forEach((report) => {
      if (report?.quote_id && report.payment_2_verified === true) p2VerifiedQuoteIds.add(report.quote_id);
    });

    // Payouts Finance has released, indexed by subcontractor + job + trade. Each
    // entry carries the amount paid and any extras charged with that payment.
    const payoutsByKey = new Map();
    payouts.forEach((p) => {
      if (!p?.quote_id || !p?.subcontractor_id) return;
      const key = `${p.subcontractor_id}|${p.quote_id}|${p.trade || ''}`;
      const acc = payoutsByKey.get(key) || { payout: 0, extras: 0, count: 0 };
      acc.payout += Number(p.payout_amount) || 0;
      acc.extras += Number(p.extras_amount) || 0;
      acc.count += 1;
      payoutsByKey.set(key, acc);
    });

    // Per overall job, per trade subcontractor cost — the same pricing the
    // Scheduling scope editor writes, so the amount due matches the scope document.
    const tradeTotalsByJob = {};
    // Management fee portion of each trade's cost, so the breakdown can tell
    // Finance whether that fee has been covered by the payouts released so far.
    const tradeFeesByJob = {};
    // Trade cost contributed by add-on documents only, so the row can show how
    // much of the overall amount due came from merged AFS / add-on contracts.
    const addOnTradeTotalsByJob = {};
    [...serviceLines, ...scopeLines].forEach((line) => {
      const jobId = line?.quote_id ? jobIdByQuote.get(line.quote_id) : null;
      if (!jobId) return;
      addLineCost(tradeTotalsByJob, jobId, line, tradeFeesByJob);
      if (line.quote_id !== jobId) addLineCost(addOnTradeTotalsByJob, jobId, line);
    });
    applyTradeMinimums(tradeTotalsByJob);

    const subcontractors = allSubcontractors.filter((sub) => sub && sub.archived !== true);
    const subByName = new Map();
    subcontractors.forEach((sub) => subByName.set(nameKey(sub.name), sub));

    // Trade → contractor, resolved on the whole job: the main contract's trade
    // assignment wins, then any add-on's, then the assignment saved on the
    // individual scope line items (which may live on an add-on quote).
    const lineAssignmentByJob = {};
    serviceLines.forEach((line) => {
      const trade = line?.assigned_contractor_trade;
      const name = normalizeName(line?.assigned_contractor_name);
      if (!line?.quote_id || !trade || !name) return;
      const jobId = jobIdByQuote.get(line.quote_id);
      if (!jobId) return;
      if (!lineAssignmentByJob[jobId]) lineAssignmentByJob[jobId] = {};
      if (!lineAssignmentByJob[jobId][trade]) lineAssignmentByJob[jobId][trade] = name;
    });

    const grouped = new Map();
    jobQuotes.forEach((jobGroup, jobId) => {
      const jobQuote = quoteById.get(jobId) || jobGroup[0];
      const lineAssignments = lineAssignmentByJob[jobId] || {};

      // Payouts are only released on jobs that are ready to pay out: the second
      // customer payment is verified, or the job already has a start date.
      const hasStartDate = jobGroup.some((q) => String(q?.job_start_date || '').trim() !== '');
      const p2Verified = jobGroup.some((q) => p2VerifiedQuoteIds.has(q.id));
      if (!hasStartDate && !p2Verified) return;

      const jobAssignments = {};
      jobGroup.forEach((q) => {
        const assignments = q.trade_contractors && typeof q.trade_contractors === 'object'
          ? q.trade_contractors
          : {};
        Object.entries(assignments).forEach(([trade, name]) => {
          if (!normalizeName(name)) return;
          if (!jobAssignments[trade]) jobAssignments[trade] = name;
        });
      });

      const trades = new Set([...Object.keys(jobAssignments), ...Object.keys(lineAssignments)]);
      const tradeTotals = tradeTotalsByJob[jobId] || emptyTradeTotals();
      const addOnTradeTotals = addOnTradeTotalsByJob[jobId] || emptyTradeTotals();
      // Documents merged into this job (AFS change orders, add-on and credit-back
      // contracts) — carried along so the row can show what rolled in.
      const addOnQuotes = jobGroup
        .filter((q) => q.id !== jobId)
        .map((q) => ({
          quoteId: q.id,
          quoteNumber: q.quote_number,
          renovationType: q.renovation_type,
          status: q.status,
          total: effectiveTotal(q),
        }));

      // Overall job value: main contract + add-ons, with credit-backs netted out.
      let mainTotal = 0;
      let addOnTotal = 0;
      let creditTotal = 0;
      const addOnLabels = [];
      jobGroup.forEach((q) => {
        const value = effectiveTotal(q);
        if (q.id === jobId) {
          mainTotal += value;
          return;
        }
        if (value < 0) creditTotal += Math.abs(value);
        else addOnTotal += value;
        const label = addOnLabel(q);
        if (!addOnLabels.includes(label)) addOnLabels.push(label);
      });
      const jobTotal = mainTotal + addOnTotal - creditTotal;
      const isPaid = jobGroup.every((q) => q.status === 'Sold Paid in Full');

      // Per-trade cost breakdown for the whole job: every priced trade with its
      // contract cost, what has been paid against it, extras charged and what is
      // still owing — the same figures the scope pricing produces.
      const { rate: taxRate, label: taxLabel } = taxInfoForQuote(jobQuote);
      const tradeFees = tradeFeesByJob[jobId] || emptyTradeTotals();
      const breakdownTrades = new Set([...Object.keys(tradeTotals), ...trades]);
      const tradeBreakdown = [...breakdownTrades]
        .map((trade) => {
          const amount = Number(tradeTotals[trade]) || 0;
          const assignedName = normalizeName(jobAssignments[trade] || lineAssignments[trade]);
          const assignedSub = assignedName ? subByName.get(nameKey(assignedName)) : null;
          const rec = (assignedSub && payoutsByKey.get(`${assignedSub.id}|${jobQuote.id}|${trade}`))
            || { payout: 0, extras: 0, count: 0 };
          const paidForTrade = isPaid ? amount : Math.min(rec.payout + rec.extras, amount);
          const mgmtFee = Number(tradeFees[trade]) || 0;
          const taxAmount = amount * (taxRate / 100);
          return {
            trade,
            subcontractorName: assignedName,
            preTax: amount,
            taxRate,
            taxLabel,
            taxAmount,
            withTax: amount + taxAmount,
            mgmtFee,
            // The fee sits on top of the trade's base cost, so it counts as paid
            // once the released payouts have covered the base (or the job is paid).
            mgmtFeePaid: mgmtFee > 0 && (isPaid || paidForTrade + 0.01 >= amount - mgmtFee),
            amount,
            paid: paidForTrade,
            extras: Number(rec.extras) || 0,
            balance: Math.max(0, amount - paidForTrade),
          };
        })
        .filter((row) => row.amount > 0 || row.paid > 0)
        .sort((a, b) => b.amount - a.amount);

      trades.forEach((trade) => {
        const rawName = jobAssignments[trade] || lineAssignments[trade];
        const name = normalizeName(rawName);
        if (!name) return;
        const sub = subByName.get(nameKey(name));
        if (!sub) return;

        if (!grouped.has(sub.id)) grouped.set(sub.id, { sub, jobs: [] });
        const amount = Number(tradeTotals[trade]) || 0;
        // Split of the overall amount due: what the add-ons contributed vs the main job.
        const addOnAmount = Math.min(amount, Number(addOnTradeTotals[trade]) || 0);
        // Recorded payouts reduce what is still owed; a job whose quote is already
        // fully paid counts as settled in full, with any recorded payout shown on top.
        const recorded = payoutsByKey.get(`${sub.id}|${jobQuote.id}|${trade}`) || { payout: 0, extras: 0, count: 0 };
        const recordedNet = recorded.payout + recorded.extras;
        const paidAmount = isPaid ? amount : Math.min(recordedNet, amount);
        const balance = Math.max(0, amount - paidAmount);
        const settled = balance <= 0.01;
        grouped.get(sub.id).jobs.push({
          quoteId: jobQuote.id,
          quoteNumber: jobQuote.quote_number,
          customerName: jobQuote.customer_name,
          trade,
          amount,
          mainAmount: Math.max(0, amount - addOnAmount),
          addOnAmount,
          paid: paidAmount,
          balance,
          recordedPayout: recorded.payout,
          recordedExtras: recorded.extras,
          payoutCount: recorded.count,
          status: settled ? 'Paid' : 'Pending',
          quoteDate: jobQuote.quote_date,
          // Consolidated overall-job figures shown alongside the trade amount.
          jobTotal,
          mainTotal,
          addOnTotal,
          creditTotal,
          addOnCount: jobGroup.length - 1,
          addOnLabels,
          addOnQuotes,
          tradeBreakdown,
        });
      });
    });

    const rows = [];
    grouped.forEach(({ sub, jobs }) => {
      let totalOwed = 0;
      let totalPaid = 0;
      let totalExtras = 0;
      jobs.forEach((job) => {
        totalPaid += job.paid;
        totalOwed += job.balance;
        totalExtras += job.recordedExtras;
      });
      // A remaining balance is simply "Pending"; there is no due-date rule here,
      // so no payables are labelled Overdue.
      const status = totalOwed > 0.01 ? 'Pending' : 'Paid';
      rows.push({
        subcontractorId: sub.id,
        name: sub.name,
        isActive: sub.is_active !== false,
        trade: sub.trade,
        email: sub.email,
        phone: sub.phone,
        totalOwed,
        totalPaid,
        totalExtras,
        status,
        jobCount: new Set(jobs.map((job) => job.quoteId)).size,
        jobs: jobs.sort((a, b) => b.amount - a.amount),
      });
    });

    rows.sort((a, b) => b.totalOwed - a.totalOwed);

    return Response.json({
      rows,
      readCounts: {
        quotes: quotes.length,
        serviceLines: serviceLines.length,
        scopeLines: scopeLines.length,
        payouts: payouts.length,
        paymentReports: paymentReports.length,
      },
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}