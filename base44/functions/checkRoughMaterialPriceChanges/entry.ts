import { createClientFromRequest } from "npm:@base44/sdk@0.8.31";
import { lookupPrice } from "../../shared/homeDepotPriceLookup.ts";

// Re-checks each priced, SKU'd item on a saved rough material list against the
// current Home Depot price (cache-first, refreshing entries older than the 7-day
// TTL) and returns the items whose price has moved more than 5% since the list
// was generated. Surfaced in the detail view before a PO goes out.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { list_id } = await req.json().catch(() => ({} as any));
    if (!list_id) {
      return Response.json({ error: "list_id is required" }, { status: 400 });
    }

    const items = await base44.asServiceRole.entities.RoughMaterialItem.filter(
      { list_id },
      "sort_order",
      500
    );
    const withSku = items.filter(
      (it) => String(it.sku || "").trim() && Number(it.unit_price) > 0
    );

    const changes: any[] = [];
    const queue = [...withSku];
    const CONCURRENCY = 5;
    const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      while (queue.length) {
        const it = queue.shift();
        if (!it) break;
        try {
          const r = await lookupPrice(base44, it.sku, { timeoutMs: 30000 });
          const cur = Number(r?.unit_price) || 0;
          const orig = Number(it.unit_price) || 0;
          if (cur > 0 && orig > 0) {
            const pct = ((cur - orig) / orig) * 100;
            if (Math.abs(pct) > 5) {
              changes.push({
                item_id: it.id,
                description: it.description || "",
                sku: it.sku,
                original_price: orig,
                current_price: cur,
                pct_change: Math.round(pct * 10) / 10,
                direction: pct > 0 ? "up" : "down",
              });
            }
          }
        } catch {
          // skip this item on lookup failure
        }
      }
    });
    await Promise.all(workers);

    changes.sort((a, b) => Math.abs(b.pct_change) - Math.abs(a.pct_change));
    return Response.json({
      changes,
      checked_at: new Date().toISOString(),
      checked_count: withSku.length,
    });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
});