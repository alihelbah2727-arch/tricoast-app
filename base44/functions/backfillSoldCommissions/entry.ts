import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import {
  computeQuoteCommission,
  TUB_TO_SHOWER_RENO_TYPE,
  TUB_TO_SHOWER_MIN_TOTAL,
  TUB_TO_SHOWER_FLAT_AMOUNT,
} from '../../shared/commissionCalc.ts';

/**
 * Admin maintenance backfill: recompute `commission_amount` for sold quotes
 * whose stored commission is $0 / missing. The stored amount is normally
 * populated only when a payment milestone is verified or finance sets the
 * percent, so a job sold before either happened reads $0 in Finance.
 *
 * Reuses the shared computeQuoteCommission rule (Tub-to-Shower scoped flat
 * floor + slab / rep-rate percentage). Add-ons / credit-back quotes inherit
 * commission from their parent job and are skipped. Uses the service role so
 * the sweep covers every rep's quotes regardless of RLS.
 */
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const svc = base44.asServiceRole;

    // Slab config is shared across all quotes — load once.
    let slabs: any[] = [];
    try {
      slabs = await svc.entities.CommissionSlab.list({ sort: 'sort_order', limit: 100 });
    } catch { /* keep empty — whole-quote slab fallback applies */ }

    const SOLD_STATUSES = ['Sold', 'Sold Paid in Full'];
    const needsBackfill = (q: any) => {
      const v = Number(q?.commission_amount) || 0;
      return v <= 0;
    };
    const isAddon = (q: any) =>
      !!q?.parent_quote_id || q?.renovation_type === 'AFS Add-on';

    let scanned = 0;
    let skippedAddon = 0;
    let noSubtotal = 0;
    let updated = 0;
    let unchanged = 0;
    const results: any[] = [];
    let cursor: string | undefined = undefined;

    for (const status of SOLD_STATUSES) {
      cursor = undefined;
      let hasMore = true;
      while (hasMore) {
        const page = await svc.entities.Quote.filter(
          { status },
          { sort: '-created_date', limit: 200, cursor },
        );
        const items = page.items || [];
        scanned += items.length;

        // Identify the quotes that need a backfill in this page.
        const targets = items.filter((q: any) => needsBackfill(q) && !isAddon(q));
        for (const q of items) {
          if (needsBackfill(q) && isAddon(q)) skippedAddon++;
        }

        // Batch-load line items for the targets (6 at a time to respect the
        // connection cap). Falls back to the whole-quote rule on read failure.
        for (let i = 0; i < targets.length; i += 6) {
          const batch = targets.slice(i, i + 6);
          const settled = await Promise.allSettled(batch.map(async (q: any) => {
            let serviceItems: any[] = [];
            let materialItems: any[] = [];
            try {
              const r = await svc.entities.ServiceLineItem.filter({ quote_id: q.id }, { limit: 500 });
              serviceItems = r.items || r;
            } catch { /* keep empty */ }
            try {
              const r = await svc.entities.MaterialLineItem.filter({ quote_id: q.id }, { limit: 500 });
              materialItems = r.items || r;
            } catch { /* keep empty */ }

            const hasItems = serviceItems.length > 0 || materialItems.length > 0;
            const subtotal = Number(q.subtotal) || Number(q.total) || 0;
            if (subtotal <= 0) { noSubtotal++; return { id: q.id, skip: true }; }

            let commissionPercent = Number(q.commission_percent) || 0;
            const financeHasRate = commissionPercent > 0 || q.commission_override_by_finance === true;
            if (!financeHasRate) commissionPercent = 9;
            const salesRepRate = financeHasRate ? commissionPercent : null;

            let amount: number;
            let slab: string;
            if (hasItems) {
              const res = computeQuoteCommission(q, serviceItems, materialItems, slabs, salesRepRate);
              amount = res.amount;
              slab = res.slab;
            } else {
              const isT2S = (q.renovation_type || '') === TUB_TO_SHOWER_RENO_TYPE;
              if (isT2S && subtotal < TUB_TO_SHOWER_MIN_TOTAL) {
                amount = TUB_TO_SHOWER_FLAT_AMOUNT;
                slab = `Flat $${TUB_TO_SHOWER_FLAT_AMOUNT}`;
              } else {
                amount = Math.round((subtotal * (commissionPercent / 100)) * 100) / 100;
                slab = `${commissionPercent}%`;
              }
            }

            const updates: any = { commission_amount: amount, commission_slab: slab };
            if (!financeHasRate) updates.commission_percent = 9;
            await svc.entities.Quote.update(q.id, updates);
            updated++;
            return { id: q.id, quote_number: q.quote_number, customer_name: q.customer_name, amount, slab };
          }));

          for (const s of settled) {
            if (s.status === 'fulfilled') {
              const r = (s as any).value;
              if (r && !r.skip && results.length < 200) results.push(r);
            }
          }
        }

        hasMore = !!page.has_more;
        cursor = page.next_cursor;
      }
    }

    return Response.json({
      scanned,
      updated,
      skippedAddon,
      noSubtotal,
      unchanged,
      results,
    });
  } catch (error) {
    return Response.json({ error: error?.message || 'Unknown error' }, { status: 500 });
  }
}