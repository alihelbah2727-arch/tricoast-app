import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const body = await req.json();

  const quoteId = body?.event?.entity_id || body?.data?.id;
  if (!quoteId) {
    return Response.json({ error: 'No quote ID provided' }, { status: 400 });
  }

  // Get the quote to find the total
  const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
  if (!quote) {
    return Response.json({ error: 'Quote not found' }, { status: 404 });
  }

  const total = quote.total || 0;
  const isAddOn = !!quote.parent_quote_id;

  const payment1 = isAddOn ? Math.round(total * 100) / 100 : Math.round(total * 0.40 * 100) / 100;
  const payment2 = isAddOn ? 0 : Math.round(total * 0.40 * 100) / 100;
  const payment3 = isAddOn ? 0 : Math.round(total * 0.20 * 100) / 100;

  // Find existing QuoteReport(s) for this quote. If duplicates exist
  // (a known issue from past re-triggers), consolidate into the one that
  // has the most manual data and delete the rest — never create a new
  // report when one already exists.
  const reports = await base44.asServiceRole.entities.QuoteReport.filter({ quote_id: quoteId });

  if (reports && reports.length > 0) {
    // Pick the report with the most data (verification flags, dates, amounts).
    // This prevents a stale empty duplicate from being chosen over the real one.
    const scoreData = (r) =>
      (r.payment_1_verified ? 10 : 0) + (r.payment_2_verified ? 10 : 0) + (r.payment_3_verified ? 10 : 0) +
      (r.payment_1_date ? 5 : 0) + (r.payment_2_date ? 5 : 0) + (r.payment_3_date ? 5 : 0) +
      (r.payment_1_amount ? 1 : 0) + (r.payment_2_amount ? 1 : 0) + (r.payment_3_amount ? 1 : 0);
    const sorted = [...reports].sort((a, b) => scoreData(b) - scoreData(a));
    const report = sorted[0];

    // Only auto-populate if amounts are still 0 (don't overwrite existing data)
    if (!report.payment_1_amount && !report.payment_2_amount && !report.payment_3_amount) {
      await base44.asServiceRole.entities.QuoteReport.update(report.id, {
        payment_1_amount: payment1,
        payment_2_amount: payment2,
        payment_3_amount: payment3,
      });
    }

    // Delete any duplicate reports for this quote, keeping only the chosen one
    for (const dup of reports) {
      if (dup.id !== report.id) {
        await base44.asServiceRole.entities.QuoteReport.delete(dup.id);
      }
    }
  } else {
    // No QuoteReport exists yet — create one with default payment split
    await base44.asServiceRole.entities.QuoteReport.create({
      quote_id: quoteId,
      lead_id: quote.lead_id || '',
      payment_1_amount: payment1,
      payment_2_amount: payment2,
      payment_3_amount: payment3,
    });
  }

  return Response.json({ success: true, payment1, payment2, payment3 });
});