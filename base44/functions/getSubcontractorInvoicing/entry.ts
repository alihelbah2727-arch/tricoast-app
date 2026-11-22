import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import {
  TRADE_SCOPES, normalizeName, nameKey, emptyTradeTotals,
  addLineCost, applyTradeMinimums, resolveRootJobId,
} from '../../shared/subcontractorTradeCost.ts';

async function readAll(entityApi: any, filter: any, sort: string, pageSize = 500, maxPages = 10) {
  const rows: any[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < maxPages; page += 1) {
    const result = await entityApi.filter(filter, { sort, limit: pageSize, cursor });
    const items = result?.items || [];
    rows.push(...items);
    if (!result?.has_more || !result?.next_cursor) break;
    cursor = result.next_cursor;
  }
  return rows;
}

async function readLinesForQuotes(entityApi: any, quoteIds: string[]) {
  const rows: any[] = [];
  for (let i = 0; i < quoteIds.length; i += 40) {
    const chunk = quoteIds.slice(i, i + 40);
    const chunkRows = await readAll(entityApi, { quote_id: { $in: chunk } }, '-created_date', 500, 6);
    rows.push(...chunkRows);
  }
  return rows;
}

const emailsForSub = (sub: any, userEmail: string) => {
  const emails = new Set<string>();
  const push = (value: any) => {
    const clean = String(value || '').trim();
    if (clean) emails.add(clean);
  };
  push(userEmail);
  push(sub?.email);
  push(sub?.installer_email);
  (sub?.installers || []).forEach((i: any) => push(i?.email));
  (sub?.contacts || []).forEach((c: any) => push(c?.email));
  return [...emails];
};

const EMPTY_TOTALS = () => ({
  position: 0, invoiced: 0, approved: 0, paid: 0, extras: 0, balance: 0, uninvoiced: 0, variance: 0,
});

// Invoice reconciliation for the signed-in subcontractor: per job and trade, the
// trade cost position, what has been invoiced, what has been paid out, and the
// remaining unreconciled balance. Reads through the service role because a
// subcontractor cannot read their own payout records directly.
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const db = base44.asServiceRole.entities;
    const myEmail = String(user.email || '').toLowerCase();

    const subcontractors = await readAll(db.Subcontractor, {}, 'name', 500, 4);
    const sub = subcontractors.find((s: any) => nameKey(s.name) === nameKey(user.full_name))
      || subcontractors.find((s: any) => emailsForSub(s, user.email).some((e) => e.toLowerCase() === myEmail))
      || null;

    if (!sub) {
      return Response.json({
        subcontractor: null, rows: [], jobs: [], invoices: [], payouts: [], totals: EMPTY_TOTALS(),
      });
    }

    const subName = normalizeName(sub.name);
    const lookupNames = [...new Set([subName, normalizeName(user.full_name)].filter(Boolean))];

    // Assignments live on scope line items and schedule tasks.
    const assignedLines: any[] = [];
    const assignedTasks: any[] = [];
    for (const name of lookupNames) {
      const [lineRows, taskRows] = await Promise.all([
        readAll(db.ServiceLineItem, { assigned_contractor_name: name }, '-created_date', 500, 6),
        readAll(db.ScheduleTask, { assigned_contractor_name: name }, '-created_date', 500, 6),
      ]);
      assignedLines.push(...lineRows);
      assignedTasks.push(...taskRows);
    }
    const assignedQuoteIds = new Set<string>();
    [...assignedLines, ...assignedTasks].forEach((row) => { if (row?.quote_id) assignedQuoteIds.add(row.quote_id); });

    const [sold, soldPaid] = await Promise.all([
      readAll(db.Quote, { status: 'Sold' }, '-created_date', 500, 8),
      readAll(db.Quote, { status: 'Sold Paid in Full' }, '-created_date', 500, 8),
    ]);
    const allQuotes = [...sold, ...soldPaid]
      .filter((q: any) => q && q.is_active !== false && q.is_deleted !== true && q.status !== 'Merged');
    const quoteById = new Map<string, any>(allQuotes.map((q: any) => [q.id, q]));

    const isMine = (q: any) => {
      const tc = q.trade_contractors && typeof q.trade_contractors === 'object' ? q.trade_contractors : {};
      const tcMatch = Object.values(tc).some((n: any) => nameKey(n) === nameKey(sub.name));
      return tcMatch || assignedQuoteIds.has(q.id);
    };
    const mine = allQuotes.filter(isMine);

    // Any parent outside the sold set is pulled in so add-ons roll up correctly.
    for (let pass = 0; pass < 2; pass += 1) {
      const missing = [...new Set(mine.map((q: any) => q.parent_quote_id).filter((id: any) => id && !quoteById.has(id)))];
      if (!missing.length) break;
      const parents = await readAll(db.Quote, { id: { $in: missing.slice(0, 40) } }, '-created_date', 500, 2);
      parents.forEach((p: any) => quoteById.set(p.id, p));
      parents.forEach((p: any) => { if (!mine.some((q: any) => q.id === p.id)) mine.push(p); });
    }

    const jobIdByQuote = new Map<string, string>();
    mine.forEach((q: any) => {
      if (!jobIdByQuote.has(q.id)) jobIdByQuote.set(q.id, resolveRootJobId(q, quoteById));
    });
    const jobIds = new Set<string>(jobIdByQuote.values());

    // Every document of a job (main contract plus add-ons) participates in the
    // trade cost totals, so the position matches the scope documents.
    const groupQuotes = new Map<string, any[]>();
    mine.forEach((q: any) => {
      const jobId = jobIdByQuote.get(q.id) || q.id;
      if (!groupQuotes.has(jobId)) groupQuotes.set(jobId, []);
      groupQuotes.get(jobId)!.push(q);
    });
    allQuotes.forEach((q: any) => {
      if (!q.parent_quote_id) return;
      const parentJob = jobIdByQuote.get(q.parent_quote_id);
      if (parentJob && groupQuotes.has(parentJob) && !groupQuotes.get(parentJob)!.some((x: any) => x.id === q.id)) {
        groupQuotes.get(parentJob)!.push(q);
        jobIdByQuote.set(q.id, parentJob);
      }
    });

    const jobQuoteIds = [...jobIdByQuote.keys()];
    const [serviceLines, scopeLines, payoutRows, invoicesByEmail, invoicesByName] = await Promise.all([
      readLinesForQuotes(db.ServiceLineItem, jobQuoteIds),
      readLinesForQuotes(db.ScopeLineItem, jobQuoteIds),
      readAll(db.SubcontractorPayout, { subcontractor_id: sub.id }, '-payout_date', 500, 6),
      (async () => {
        const emails = emailsForSub(sub, user.email);
        if (!emails.length) return [];
        return readAll(db.ContractorInvoice, { contractor_email: { $in: emails } }, '-invoice_date', 500, 4);
      })(),
      readAll(db.ContractorInvoice, { contractor_name: sub.name }, '-invoice_date', 500, 4),
    ]);

    const tradeTotalsByJob: Record<string, any> = {};
    [...serviceLines, ...scopeLines].forEach((line: any) => {
      const jobId = line?.quote_id ? jobIdByQuote.get(line.quote_id) : null;
      if (!jobId) return;
      addLineCost(tradeTotalsByJob, jobId, line);
    });
    applyTradeMinimums(tradeTotalsByJob);

    const invoiceMap = new Map<string, any>();
    [...invoicesByEmail, ...invoicesByName].forEach((inv: any) => {
      if (inv?.id && !invoiceMap.has(inv.id)) invoiceMap.set(inv.id, inv);
    });
    const rootForQuote = (quoteId: string) => {
      if (!quoteId) return '';
      if (jobIdByQuote.has(quoteId)) return jobIdByQuote.get(quoteId)!;
      const quote = quoteById.get(quoteId);
      return quote ? resolveRootJobId(quote, quoteById) : '';
    };

    // Row key = job + trade. A missing trade is tracked as an unallocated row so
    // every invoice and payout is still accounted for on its job.
    const rowMap = new Map<string, any>();
    const ensureRow = (jobId: string, tradeRaw: string) => {
      const trade = String(tradeRaw || '').trim();
      const key = `${jobId}||${trade}`;
      if (rowMap.has(key)) return rowMap.get(key);
      const jobQuote = quoteById.get(jobId);
      const row = {
        jobId,
        quoteNumber: jobQuote?.quote_number || '',
        customerName: jobQuote?.customer_name || '',
        trade,
        position: 0,
        invoiced: 0,
        approved: 0,
        paid: 0,
        extras: 0,
        payoutCount: 0,
        invoiceCount: 0,
      };
      rowMap.set(key, row);
      return row;
    };

    groupQuotes.forEach((group, jobId) => {
      const jobAssignments: Record<string, string> = {};
      group.forEach((q: any) => {
        const assignments = q.trade_contractors && typeof q.trade_contractors === 'object' ? q.trade_contractors : {};
        Object.entries(assignments).forEach(([trade, name]: any) => {
          if (!normalizeName(name)) return;
          if (!jobAssignments[trade]) jobAssignments[trade] = name;
        });
      });
      const lineAssignments: Record<string, string> = {};
      serviceLines.forEach((line: any) => {
        if (line?.quote_id && (jobIdByQuote.get(line.quote_id) || '') !== jobId) return;
        const trade = line?.assigned_contractor_trade;
        const name = normalizeName(line?.assigned_contractor_name);
        if (!trade || !name) return;
        if (!lineAssignments[trade]) lineAssignments[trade] = name;
      });

      const totals = tradeTotalsByJob[jobId] || emptyTradeTotals();
      const trades = new Set([...Object.keys(totals), ...Object.keys(jobAssignments), ...Object.keys(lineAssignments)]);
      trades.forEach((trade) => {
        const assignedName = normalizeName(jobAssignments[trade] || lineAssignments[trade]);
        if (!assignedName) return;
        if (nameKey(assignedName) !== nameKey(sub.name)) return;
        const row = ensureRow(jobId, trade);
        row.position += Number(totals[trade]) || 0;
      });
    });

    invoiceMap.forEach((inv: any) => {
      const jobId = rootForQuote(inv.quote_id);
      if (!jobId || !jobIds.has(jobId)) return;
      const row = ensureRow(jobId, inv.trade || '');
      const amount = Number(inv.total_amount) || 0;
      row.invoiced += amount;
      row.invoiceCount += 1;
      if (inv.status === 'approved') row.approved += amount;
    });

    const payouts: any[] = [];
    payoutRows.forEach((p: any) => {
      const jobId = rootForQuote(p.quote_id);
      if (!jobId || !jobIds.has(jobId)) return;
      const row = ensureRow(jobId, p.trade || '');
      const amount = Number(p.payout_amount) || 0;
      const extras = Number(p.extras_amount) || 0;
      row.paid += amount;
      row.extras += extras;
      row.payoutCount += 1;
      const jobQuote = quoteById.get(jobId);
      payouts.push({
        id: p.id,
        jobId,
        quoteNumber: p.quote_number || jobQuote?.quote_number || '',
        customerName: p.customer_name || jobQuote?.customer_name || '',
        trade: p.trade || '',
        amount,
        extras,
        extrasNote: p.extras_note || '',
        chargeType: p.charge_type === 'material' ? 'material' : 'extras',
        date: p.payout_date || '',
        note: p.note || '',
      });
    });

    const rows = [...rowMap.values()].map((row) => {
      const paidTotal = row.paid + row.extras;
      return {
        ...row,
        paid: paidTotal,
        balance: Math.max(0, row.position - paidTotal),
        uninvoiced: row.position - row.invoiced,
        variance: row.invoiced - row.position,
      };
    }).filter((row) => row.position > 0 || row.invoiced > 0 || row.paid > 0 || row.payoutCount > 0 || row.invoiceCount > 0)
      .sort((a, b) => {
        const byJob = String(a.quoteNumber).localeCompare(String(b.quoteNumber));
        return byJob !== 0 ? byJob : String(a.trade).localeCompare(String(b.trade));
      });

    const jobs = [...groupQuotes.entries()].map(([jobId, group]) => {
      const jobQuote = quoteById.get(jobId) || group[0] || {};
      const jobTrades = new Set<string>();
      group.forEach((q: any) => {
        const assignments = q.trade_contractors && typeof q.trade_contractors === 'object' ? q.trade_contractors : {};
        Object.entries(assignments).forEach(([trade, name]: any) => {
          if (nameKey(name) === nameKey(sub.name)) jobTrades.add(trade);
        });
      });
      rows.filter((r) => r.jobId === jobId).forEach((r) => { if (r.trade) jobTrades.add(r.trade); });
      return {
        id: jobId,
        quoteNumber: jobQuote.quote_number || '',
        customerName: jobQuote.customer_name || '',
        address: jobQuote.customer_address || '',
        trades: [...jobTrades].sort((a, b) => TRADE_SCOPES.indexOf(a) - TRADE_SCOPES.indexOf(b)),
      };
    }).sort((a, b) => String(a.quoteNumber).localeCompare(String(b.quoteNumber)));

    const totals = rows.reduce((acc, row) => {
      acc.position += row.position;
      acc.invoiced += row.invoiced;
      acc.approved += row.approved;
      acc.paid += row.paid;
      acc.extras += row.extras;
      acc.balance += row.balance;
      acc.uninvoiced += row.uninvoiced;
      acc.variance += row.variance;
      return acc;
    }, EMPTY_TOTALS());

    const invoices = [...invoiceMap.values()]
      .filter((inv: any) => jobIds.has(rootForQuote(inv.quote_id)) || !inv.quote_id)
      .map((inv: any) => ({
        id: inv.id,
        invoiceNumber: inv.invoice_number || '',
        invoiceDate: inv.invoice_date || '',
        totalAmount: Number(inv.total_amount) || 0,
        status: inv.status || 'pending',
        trade: inv.trade || '',
        description: inv.description || '',
        quoteId: inv.quote_id || '',
        quoteNumber: inv.quote_number || '',
        customerName: inv.customer_name || '',
        fileName: inv.file_name || '',
        fileUrl: inv.file_url || '',
        reviewNotes: inv.review_notes || '',
      }))
      .sort((a: any, b: any) => String(b.invoiceDate).localeCompare(String(a.invoiceDate)));

    payouts.sort((a: any, b: any) => String(b.date).localeCompare(String(a.date)));

    return Response.json({
      subcontractor: { id: sub.id, name: sub.name, trade: sub.trade || '', email: sub.email || user.email },
      rows,
      jobs,
      invoices,
      payouts,
      totals,
    });
  } catch (error: any) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}