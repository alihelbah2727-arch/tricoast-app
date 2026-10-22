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
  const quoteTotal = Number(quote.subtotal) || Number(quote.total) || 0;
  const quoteUpdates = {};

  // Tub to Shower is the one renovation type with a commission floor: below
  // $9,000 of pre-tax project value the consultant is paid a flat $250 instead
  // of a percentage (mirrors getCommission on the client). At or above the
  // threshold the usual percentage applies to the same pre-tax value.
  const isTubToShower = quote.renovation_type === 'Tub to Shower Conversion';
  const tubToShowerFlat = isTubToShower && quoteTotal < 9000;

  if (tubToShowerFlat) {
    if (Math.abs(commissionTotal - 250) > 0.001) {
      commissionTotal = 250;
      quoteUpdates.commission_amount = 250;
    }
    if (quote.commission_slab !== 'Flat $250') {
      quoteUpdates.commission_slab = 'Flat $250';
    }
  } else {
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
  }

  if (Object.keys(quoteUpdates).length > 0) {
    await base44.asServiceRole.entities.Quote.update(quote.id, quoteUpdates);
  }

  // NOTE: Collecting (verifying) payments 1/2/3 must NOT mark the consultant's
  // commission as paid. The commission_paid_1/2/3 fields are the single source
  // of truth for how much of the consultant's commission has actually been
  // paid out, and they are set ONLY by finance via the manual "Mark Paid"
  // action. Verifying a customer payment here only (re)computes the commission
  // entitlement (commission_percent / commission_amount on the Quote) above.
  return Response.json({ message: 'Commission entitlement refreshed; payout amounts left untouched' });
});