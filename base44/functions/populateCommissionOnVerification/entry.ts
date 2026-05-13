import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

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

  const commissionTotal = quote.commission_amount || 0;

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

  // Send email notification to the sales rep
  if (quote.sales_rep_email) {
    const milestoneLabels = { 1: '1st', 2: '2nd', 3: '3rd' };
    const commissionLines = newlyVerified
      .filter(n => updates[`commission_paid_${n}`] !== undefined)
      .map(n => `• ${milestoneLabels[n]} Payment Commission: $${updates[`commission_paid_${n}`].toFixed(2)}`)
      .join('\n');

    const paymentAmountLines = newlyVerified
      .map(n => `• ${milestoneLabels[n]} Payment Amount: $${(payments[n - 1] || 0).toFixed(2)}`)
      .join('\n');

    await base44.asServiceRole.integrations.Core.SendEmail({
      to: quote.sales_rep_email,
      subject: `Commission Update – ${quote.customer_name} (${quote.quote_number || quote.id})`,
      body: `Hi ${quote.sales_rep_name || 'there'},\n\nA payment has been verified for your quote and your commission record has been updated.\n\nQuote: ${quote.quote_number || quote.id}\nCustomer: ${quote.customer_name}\n\nVerified Payments:\n${paymentAmountLines}\n\nCommission Credited:\n${commissionLines}\n\nTotal Commission on Quote: $${commissionTotal.toFixed(2)}\n\nPlease reach out to Finance if you have any questions.\n\nThank you!`,
    });
  }

  return Response.json({ success: true, updates });
});