import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Compares every recorded payment schedule with the price on its quote, then
// states — from the record facts only — why the two do not line up.
//
// The conclusion is reached from the numbers (schedule vs contract total,
// pre-tax subtotal, duplicate schedule, missing final installment), and the LLM
// only puts that conclusion into a finance-ready sentence, so a reason can
// never invent a cause the records do not support.

const PAGE_SIZE = 500;
const MAX_PAGES = 40;
const MAX_ROWS = 300;
const AI_BATCH = 50;
const AI_CONCURRENCY = 3;
const TOLERANCE = 0.5;

const ALLOWED_ROLES = new Set([
  'admin',
  'data_admin',
  'finance',
  'contract_admin',
  'sales_manager',
  'operations_manager',
]);

const round = (value) => Math.round((Number(value) || 0) * 100) / 100;
const money = (value) =>
  new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(Number(value) || 0);

async function loadAll(entityApi, sort) {
  const rows = [];
  let cursor = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await entityApi.filter({}, { limit: PAGE_SIZE, sort, cursor });
    rows.push(...(result?.items || []));
    if (!result?.has_more || !result?.next_cursor) break;
    cursor = result.next_cursor;
  }
  return rows;
}

/** One report per quote: prefer the copy that actually holds payment data. */
function pickReports(reports) {
  const hasData = (report) =>
    report.payment_1_verified ||
    report.payment_2_verified ||
    report.payment_3_verified ||
    report.addon_payment_verified ||
    report.payment_1_date ||
    report.payment_2_date ||
    report.payment_3_date ||
    Number(report.payment_1_amount) > 0 ||
    Number(report.payment_2_amount) > 0 ||
    Number(report.payment_3_amount) > 0;

  const map = new Map();
  for (const report of reports) {
    if (!report.quote_id) continue;
    const existing = map.get(report.quote_id);
    if (!existing) {
      map.set(report.quote_id, report);
      continue;
    }
    const reportHas = hasData(report);
    const existingHas = hasData(existing);
    if (reportHas && !existingHas) map.set(report.quote_id, report);
    else if (reportHas === existingHas && new Date(report.updated_date || 0) > new Date(existing.updated_date || 0)) {
      map.set(report.quote_id, report);
    }
  }
  return map;
}

function buildInstallments(report) {
  return [1, 2, 3].map((n) => ({
    n,
    amount: round(report[`payment_${n}_amount`]),
    date: report[`payment_${n}_date`] || '',
    verified: Boolean(report[`payment_${n}_verified`]),
    status: report[`payment_${n}_status`] || '',
  }));
}

function describeInstallments(installments) {
  const parts = installments
    .filter((row) => row.amount !== 0 || row.date || row.verified || row.status)
    .map((row) => {
      const bits = [`P${row.n} ${money(row.amount)}`];
      if (row.date) bits.push(`paid ${String(row.date).slice(0, 10)}`);
      if (row.verified) bits.push('verified');
      if (row.status) bits.push(row.status.toLowerCase());
      return bits.join(' · ');
    });
  return parts.length ? parts.join(' | ') : 'No installment amounts or dates recorded';
}

/**
 * The evidence-backed conclusion for one mismatch. `grounded` is true only when
 * the numbers themselves point at a cause; otherwise the finding states the gap.
 */
function classify({ installments, contractTotal, subtotal, defined, status, variance }) {
  const near = (a, b) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.01);
  const definedCount = installments.filter((row) => row.amount > 0).length;
  const hasDates = installments.some((row) => row.date);
  const hasVerification = installments.some((row) => row.verified);
  const gap = money(Math.abs(variance));

  if (defined === 0) {
    return {
      grounded: false,
      finding: hasDates || hasVerification
        ? `No installment amount is recorded even though a payment date or verification exists, so the ${money(
            contractTotal
          )} contract value is entirely unaccounted for in the payment schedule. The records do not show what was intended.`
        : `No installment amounts are recorded, so the ${money(
            contractTotal
          )} contract value is not covered by any payment. The records do not show what was intended.`,
    };
  }

  if (contractTotal <= 0) {
    return {
      grounded: false,
      finding: `The quote carries no contract total, so the ${money(
        defined
      )} of recorded installments cannot be reconciled against a price.`,
    };
  }

  if (status === 'Cancelled') {
    return {
      grounded: true,
      finding: `The job is cancelled but the schedule still totals ${money(
        defined
      )} against a ${money(contractTotal)} contract, so the installments were never re-cut after the cancellation.`,
    };
  }

  if (subtotal > 0 && near(defined, subtotal) && !near(subtotal, contractTotal)) {
    return {
      grounded: true,
      finding: `The installments total ${money(
        defined
      )}, which matches the pre-tax subtotal rather than the ${money(
        contractTotal
      )} contract total, so the schedule appears to have been built before tax was applied.`,
    };
  }

  if (near(defined, contractTotal * 2)) {
    return {
      grounded: true,
      finding: `The installments total ${money(
        defined
      )}, roughly twice the ${money(contractTotal)} contract, which looks like the schedule was entered twice.`,
    };
  }

  if (variance < 0 && installments[2].amount === 0 && definedCount <= 2) {
    return {
      grounded: true,
      finding: `Only ${definedCount === 1 ? 'one installment is' : 'the first two installments are'} defined, totalling ${money(
        defined
      )}; the final installment against the ${money(
        contractTotal
      )} contract was never set, leaving ${gap} unscheduled.`,
    };
  }

  const allCollected =
    definedCount > 0 && installments.filter((row) => row.amount > 0 && row.date).length === definedCount;

  if (variance < 0) {
    return {
      grounded: false,
      finding: allCollected
        ? `Every defined installment has a payment date, but together they collect ${money(
            defined
          )} — ${gap} short of the ${money(
            contractTotal
          )} contract total, so the balance was never scheduled or billed. The records do not show why.`
        : `The installments total ${money(defined)}, ${gap} below the ${money(
            contractTotal
          )} contract total, so part of the price is not covered by any installment. The records do not show why the schedule was set this way.`,
    };
  }

  return {
    grounded: false,
    finding: allCollected
      ? `Every defined installment has been paid, and together they collect ${money(
          defined
        )} — ${gap} more than the ${money(
          contractTotal
        )} contract total. The records do not show whether the quote was repriced after the schedule was set.`
      : `The installments total ${money(defined)}, ${gap} above the ${money(
          contractTotal
        )} contract total, so the customer is scheduled to be billed more than the quote. The records do not show why the schedule was set this way.`,
  };
}

async function phraseReasons(base44, rows) {
  const phrased = new Map();
  if (!rows.length) return phrased;

  const batches = [];
  for (let index = 0; index < rows.length; index += AI_BATCH) {
    batches.push(rows.slice(index, index + AI_BATCH));
  }

  const runBatch = async (batch) => {
    const facts = batch.map((row) => ({
      id: row.quoteId,
      quote: row.quoteNumber,
      status: row.status,
      contract_total: row.contractTotal,
      payments_defined: row.paymentsDefined,
      variance: row.variance,
      finding: row.finding,
      installments: row.installments.map((inst) => ({
        installment: inst.n,
        amount: inst.amount,
        date: inst.date,
        verified: inst.verified,
        status: inst.status,
      })),
    }));

    const prompt = [
      'You are a finance analyst at a renovation company writing notes for the finance team.',
      'For each job below, the payment schedule does not match the quote price. The "finding" is the conclusion already established from the records.',
      'Rewrite each finding as one clear sentence (maximum 45 words). Keep every amount exactly as given. Do not change or soften the conclusion, do not add a cause that is not in the finding, and do not recommend actions. If the finding says the records do not show why, keep that statement.',
      'Return one entry per job id, in the same order.',
      '',
      'JOBS:',
      JSON.stringify(facts),
    ].join('\n');

    const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt,
      response_json_schema: {
        type: 'object',
        properties: {
          reasons: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                reason: { type: 'string' },
              },
              required: ['id', 'reason'],
            },
          },
        },
        required: ['reasons'],
      },
    });

    for (const entry of result?.reasons || []) {
      if (!entry?.id || !entry?.reason) continue;
      phrased.set(entry.id, String(entry.reason).trim());
    }
  };

  for (let index = 0; index < batches.length; index += AI_CONCURRENCY) {
    const group = batches.slice(index, index + AI_CONCURRENCY);
    await Promise.allSettled(group.map((batch) => runBatch(batch)));
  }

  return phrased;
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((error) => (error.status === 401 ? null : Promise.reject(error)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!ALLOWED_ROLES.has(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const svc = base44.asServiceRole.entities;
    const reports = await loadAll(svc.QuoteReport, '-updated_date');
    const reportByQuote = pickReports(reports);

    // A couple of legacy payment records point at a placeholder quote id, which
    // the id filter rejects outright.
    const recordId = /^[0-9a-f]{24}$/i;
    const quoteIds = [...reportByQuote.keys()].filter((id) => recordId.test(id));
    const quotes = [];
    for (let index = 0; index < quoteIds.length; index += 100) {
      const chunk = quoteIds.slice(index, index + 100);
      const page = await svc.Quote.filter({ id: { $in: chunk } }, { limit: 100 });
      quotes.push(...(page?.items || []));
    }
    const quoteById = new Map(quotes.map((quote) => [quote.id, quote]));

    let reviewed = 0;
    const candidates = [];

    for (const [quoteId, report] of reportByQuote) {
      const quote = quoteById.get(quoteId);
      if (!quote || quote.is_deleted) continue;

      const installments = buildInstallments(report);
      const defined = round(installments.reduce((sum, row) => sum + row.amount, 0));
      const hasRecordedPayment =
        defined !== 0 || installments.some((row) => row.date || row.verified || row.status);
      // Nothing was ever recorded for this quote: there is no payment to compare.
      if (!hasRecordedPayment) continue;

      reviewed += 1;

      const contractTotal = round(
        quote.manual_total_override !== null && quote.manual_total_override !== undefined
          ? quote.manual_total_override
          : quote.total
      );
      const variance = round(defined - contractTotal);
      if (Math.abs(variance) <= TOLERANCE) continue;

      const subtotal = round(quote.subtotal);
      const conclusion = classify({
        installments,
        contractTotal,
        subtotal,
        defined,
        status: quote.status || '',
        variance,
      });

      candidates.push({
        quoteId,
        quoteNumber: quote.quote_number || '—',
        customerName: quote.customer_name || '',
        status: quote.status || '',
        soldDate: quote.sold_date || '',
        contractTotal,
        paymentsDefined: defined,
        variance,
        installments,
        grounded: conclusion.grounded,
        finding: conclusion.finding,
        detail: describeInstallments(installments),
      });
    }

    candidates.sort((a, b) => Math.abs(b.variance) - Math.abs(a.variance));
    const truncated = Math.max(0, candidates.length - MAX_ROWS);
    const rows = candidates.slice(0, MAX_ROWS);

    let phrased = new Map();
    try {
      phrased = await phraseReasons(base44, rows);
    } catch (error) {
      // The comparison still stands without the wording pass: each row keeps
      // the conclusion reached from its own numbers.
      phrased = new Map();
    }

    return Response.json({
      reviewed,
      mismatchCount: candidates.length,
      truncated,
      generatedAt: new Date().toISOString(),
      rows: rows.map((row) => ({
        quoteId: row.quoteId,
        quoteNumber: row.quoteNumber,
        customerName: row.customerName,
        status: row.status,
        soldDate: row.soldDate,
        contractTotal: row.contractTotal,
        paymentsDefined: row.paymentsDefined,
        variance: row.variance,
        reason: phrased.get(row.quoteId) || row.finding,
        grounded: row.grounded,
        detail: row.detail,
      })),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}