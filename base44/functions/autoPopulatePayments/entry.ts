import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const round2 = (n) => Math.round((n || 0) * 100) / 100;

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  // The calling shape varies: the entity workflow sends the trigger payload, a
  // manual or backfill call sends { quote_id }. An empty or malformed body must
  // never throw — that is what surfaced as "user worker threw an exception".
  const body = await req.json().catch(() => ({}));
  const rawId =
    body?.event?.entity_id ||
    body?.data?.id ||
    body?.entity_id ||
    body?.quote_id ||
    body?.args?.quote_id ||
    body?.args?.entity_id ||
    (Array.isArray(body?.data) ? body.data[0]?.id : undefined);
  const quoteId = Array.isArray(rawId) ? rawId[0]?.id : rawId;

  if (!quoteId || typeof quoteId !== 'string') {
    return Response.json({ error: 'No quote ID provided' }, { status: 400 });
  }

  const quote = await base44.asServiceRole.entities.Quote.get(quoteId).catch(() => null);
  if (!quote) {
    return Response.json({ error: 'Quote not found' }, { status: 404 });
  }

  const total = quote.total || 0;
  const isAddOn = !!quote.parent_quote_id;
  // Tile Install jobs are sold on one payment for the full contract value, due
  // at signing (the Cera Stone tile-install contract already prints a single
  // payment), so they get one milestone instead of the standard 40/40/20 split.
  const singlePayment = isAddOn || quote.renovation_type === 'Tile Install';

  const payment1 = singlePayment ? round2(total) : round2(total * 0.40);
  const payment2 = singlePayment ? 0 : round2(total * 0.40);
  const payment3 = singlePayment ? 0 : round2(total * 0.20);

  // Find existing QuoteReport(s) for this quote. If duplicates exist
  // (a known issue from past re-triggers), consolidate into the one that
  // has the most manual data and delete the rest — never create a new
  // report when one already exists.
  const reports = await base44.asServiceRole.entities.QuoteReport.filter({ quote_id: quoteId });

  if (reports && reports.length > 0) {
    // Pick the report with the most data (verification flags, dates, amounts).
    // This prevents a stale empty duplicate from being chosen over the real one.
    // A row that carries a recorded consultant payout or a billed invoice is
    // finance's data: it is always the one kept, and it is never deleted below.
    const holdsFinanceData = (r) => [1, 2, 3].some((n) =>
      (Number(r[`commission_paid_${n}`]) || 0) > 0 ||
      !!r[`commission_billed_${n}`] ||
      !!r[`commission_invoice_url_${n}`]);
    const scoreData = (r) =>
      (holdsFinanceData(r) ? 100 : 0) +
      (r.payment_1_verified ? 10 : 0) + (r.payment_2_verified ? 10 : 0) + (r.payment_3_verified ? 10 : 0) +
      (r.payment_1_date ? 5 : 0) + (r.payment_2_date ? 5 : 0) + (r.payment_3_date ? 5 : 0) +
      (r.payment_1_amount ? 1 : 0) + (r.payment_2_amount ? 1 : 0) + (r.payment_3_amount ? 1 : 0);
    const sorted = [...reports].sort((a, b) => scoreData(b) - scoreData(a));
    const report = sorted[0];

    // Only auto-populate if amounts are still 0 (never overwrite real payment
    // data), and only when the contract value is actually known: a quote can be
    // marked Sold before its totals are written, and recording 40/40/20 of zero
    // leaves finance with nothing to verify. Every later update of a sold quote
    // re-runs this, so the split lands as soon as the total exists.
    const amountsUnset = !report.payment_1_amount && !report.payment_2_amount && !report.payment_3_amount;
    const populated = amountsUnset && total > 0;
    if (populated) {
      await base44.asServiceRole.entities.QuoteReport.update(report.id, {
        payment_1_amount: payment1,
        payment_2_amount: payment2,
        payment_3_amount: payment3,
      });
    }

    // Delete any duplicate reports for this quote, keeping only the chosen one
    for (const dup of reports) {
      if (dup.id !== report.id && !holdsFinanceData(dup)) {
        await base44.asServiceRole.entities.QuoteReport.delete(dup.id);
      }
    }

    return Response.json({
      success: true,
      populated,
      total,
      payment1,
      payment2,
      payment3,
      skipped: populated ? null : (amountsUnset ? 'quote total is 0 — amounts left for a later run' : 'amounts already set'),
    });
  }

  // No QuoteReport exists yet — create one with the default payment split, but
  // never seed it with zeros while the total is unknown.
  if (total <= 0) {
    return Response.json({ success: true, populated: false, total, skipped: 'quote total is 0 — no report created yet' });
  }

  await base44.asServiceRole.entities.QuoteReport.create({
    quote_id: quoteId,
    lead_id: quote.lead_id || '',
    payment_1_amount: payment1,
    payment_2_amount: payment2,
    payment_3_amount: payment3,
  });

  return Response.json({ success: true, populated: true, total, payment1, payment2, payment3 });
});