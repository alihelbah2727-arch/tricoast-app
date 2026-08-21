import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);

  const { event, data, old_data } = await req.json();
  const quoteReportId = data?.id || event?.entity_id;

  if (!quoteReportId || !data) {
    return Response.json({ message: 'No data, skipping' });
  }

  // Determine which payment milestones were just verified (flipped from false -> true)
  const newlyVerified = [1, 2, 3].filter(n => {
    const key = `payment_${n}_verified`;
    return data[key] === true && (!old_data || old_data[key] !== true);
  });

  if (newlyVerified.length === 0) {
    return Response.json({ message: 'No newly verified payments, skipping' });
  }

  // Fetch associated quote for commission_amount
  const quotes = await base44.asServiceRole.entities.Quote.filter({ id: data.quote_id });
  const quote = quotes[0];
  if (!quote) {
    return Response.json({ error: 'Quote not found' }, { status: 404 });
  }

  // Base consultant commission defaults to 9% when a payment is verified,
  // but finance can override it anytime (commission_percent on the Quote).
  // Only auto-apply the 9% base when finance has not set a value yet.
  let commissionPercent = Number(quote.commission_percent) || 0;
  let commissionTotal = Number(quote.commission_amount) || 0;
  const quoteTotal = Number(quote.total) || 0;
  const quoteUpdates = {};

  if ((!commissionPercent || commissionPercent === 0) && !quote.commission_override_by_finance) {
    commissionPercent = 9;
    quoteUpdates.commission_percent = 9;
  }

  // (Re)compute the commission amount from the active percent so splits are correct
  if (commissionPercent > 0) {
    const computedAmount = Math.round(((quoteTotal * commissionPercent) / 100) * 100) / 100;
    if (Math.abs(computedAmount - commissionTotal) > 0.001) {
      commissionTotal = computedAmount;
      quoteUpdates.commission_amount = computedAmount;
    }
  }

  if (Object.keys(quoteUpdates).length > 0) {
    await base44.asServiceRole.entities.Quote.update(quote.id, quoteUpdates);
  }

  // Calculate proportional commission splits based on payment amounts
  const payments = [
    data.payment_1_amount || 0,
    data.payment_2_amount || 0,
    data.payment_3_amount || 0,
  ];
  const paymentTotal = payments.reduce((s, p) => s + p, 0);

  const updates = {};

  for (const n of newlyVerified) {
    const commissionPaidKey = `commission_paid_${n}`;
    // Only auto-populate if not already manually set
    if (!data[commissionPaidKey]) {
      const paymentAmount = payments[n - 1];
      let commissionShare = 0;
      if (paymentTotal > 0 && paymentAmount > 0) {
        commissionShare = (paymentAmount / paymentTotal) * commissionTotal;
      } else if (paymentTotal === 0 && n === 1) {
        commissionShare = commissionTotal;
      }
      updates[commissionPaidKey] = Math.round(commissionShare * 100) / 100;
    }
  }

  if (Object.keys(updates).length === 0) {
    return Response.json({ message: 'Commission already set manually, skipping auto-populate' });
  }

  await base44.asServiceRole.entities.QuoteReport.update(quoteReportId, updates);

  return Response.json({ success: true, updates });
});