import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import {
  computeQuoteCommission,
  TUB_TO_SHOWER_RENO_TYPE,
} from '../../shared/commissionCalc.ts';
import { isCommissionLocked } from '../../shared/commissionLock.ts';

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

  // Commission payout lock: once finance has recorded any consultant payout for
  // this job, the payable commission is frozen. Verifying a later customer
  // payment (routinely triggered after an add-on pricing update) must never
  // recompute it — the amount and the recorded payout stay as entered.
  if (isCommissionLocked(data)) {
    return Response.json({ message: 'Commission locked after a payout was recorded; entitlement left untouched' });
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
  const quoteUpdates = {};

  // Finance has taken control of the rate when a non-zero percent is stored OR
  // the override flag is set. Otherwise the base 9% applies.
  const financeHasRate = commissionPercent > 0 || quote.commission_override_by_finance === true;
  if (!financeHasRate) {
    commissionPercent = 9;
    quoteUpdates.commission_percent = 9;
  }

  // Fetch the quote's line items + commission slabs so the Tub-to-Shower floor
  // is scoped to the eligible line items only (unrelated items stay on the
  // ordinary percentage). Falls back to the whole-quote path when the reads
  // fail, so verification never stalls on a transient read error.
  let serviceItems: any[] = [];
  let materialItems: any[] = [];
  let slabs: any[] = [];
  try {
    serviceItems = await base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quote.id });
  } catch { /* keep empty — whole-quote fallback below */ }
  try {
    materialItems = await base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quote.id });
  } catch { /* keep empty */ }
  try {
    slabs = await base44.asServiceRole.entities.CommissionSlab.list('sort_order', 100);
  } catch { /* keep empty */ }

  const hasLineItems = serviceItems.length > 0 || materialItems.length > 0;
  const salesRepRate = financeHasRate ? commissionPercent : null;

  let computedAmount: number;
  let computedSlab: string;
  if (hasLineItems) {
    const result = computeQuoteCommission(quote, serviceItems, materialItems, slabs, salesRepRate);
    computedAmount = result.amount;
    computedSlab = result.slab;
  } else {
    // No line items (very young quote or read failure) — fall back to the
    // whole-quote rule so verification still stores a sensible amount.
    const quoteTotal = Number(quote.subtotal) || Number(quote.total) || 0;
    const isT2S = quote.renovation_type === TUB_TO_SHOWER_RENO_TYPE;
    if (isT2S && quoteTotal < 9000) {
      computedAmount = 250;
      computedSlab = 'Flat $250';
    } else {
      computedAmount = Math.round(((quoteTotal * commissionPercent) / 100) * 100) / 100;
      computedSlab = `${commissionPercent}%`;
    }
  }

  if (Math.abs(computedAmount - commissionTotal) > 0.001) {
    commissionTotal = computedAmount;
    quoteUpdates.commission_amount = computedAmount;
  }
  if (quote.commission_slab !== computedSlab) {
    quoteUpdates.commission_slab = computedSlab;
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