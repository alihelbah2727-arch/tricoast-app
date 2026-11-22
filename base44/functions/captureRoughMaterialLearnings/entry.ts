import { createClientFromRequest } from "npm:@base44/sdk@0.8.31";

// Feedback loop: diffs the PM's edited RoughMaterialItem rows against the
// advisor's original_snapshot (captured at saveRoughMaterials time) and writes
// a single AgentLearningNote summarizing the corrections. Runs as the service
// role so non-admin PMs can trigger it (AgentLearningNote.create is admin-only).
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { list_id, approve } = await req.json().catch(() => ({} as any));
    if (!list_id) {
      return Response.json({ error: "list_id is required" }, { status: 400 });
    }

    let list = await base44.asServiceRole.entities.RoughMaterialList.get(list_id);
    if (!list) {
      return Response.json({ error: "List not found" }, { status: 404 });
    }

    // Approval runs here (service role) so project managers / PO orderers are
    // not blocked by client-side RLS when approving.
    if (approve && list.status !== "approved") {
      const allowed = ["admin", "po_orderer", "project_manager"];
      if (!allowed.includes(user.role)) {
        return Response.json({ error: "You do not have permission to approve rough materials." }, { status: 403 });
      }
      list = await base44.asServiceRole.entities.RoughMaterialList.update(list_id, {
        status: "approved",
        approved_by: user.full_name || user.email || "",
        approved_at: new Date().toISOString(),
      });
    }

    // Learnings are switched off: PM edits no longer write new AgentLearningNote
    // records. Approval above still runs, and existing notes stay in place.
    const LEARNINGS_ENABLED = false;
    if (!LEARNINGS_ENABLED) {
      return Response.json({
        success: true,
        approved: !!approve,
        note: null,
        learnings_disabled: true,
      });
    }

    let original: any[] = [];
    try {
      original = list.original_snapshot ? JSON.parse(list.original_snapshot) : [];
    } catch {
      original = [];
    }
    if (!Array.isArray(original) || original.length === 0) {
      return Response.json({
        success: true,
        approved: !!approve,
        note: null,
        reason: "No original snapshot to compare against (list predates the feedback loop).",
      });
    }

    const current = await base44.asServiceRole.entities.RoughMaterialItem.filter(
      { list_id },
      "sort_order",
      500
    );

    const norm = (s: any) => String(s ?? "").trim().toLowerCase();
    const pick = (m: any) => ({
      description: m.description || "",
      sku: m.sku || "",
      store_qty: Number(m.store_qty) || 0,
      shop_qty: Number(m.shop_qty) || 0,
      colour: m.colour || "",
      unit: m.unit || "",
      unit_price: Number(m.unit_price) || 0,
      notes: m.notes || "",
    });

    const orig = original.map(pick);
    const cur = current.map(pick);

    const origByDesc = new Map<string, any>();
    orig.forEach((o) => { if (norm(o.description)) origByDesc.set(norm(o.description), o); });
    const curByDesc = new Map<string, any>();
    cur.forEach((c) => { if (norm(c.description)) curByDesc.set(norm(c.description), c); });

    const lines: string[] = [];

    // Removed items
    for (const o of orig) {
      const key = norm(o.description);
      if (key && !curByDesc.has(key)) {
        const qty = o.store_qty + o.shop_qty;
        lines.push(`Removed "${o.description}"${qty ? ` (was qty ${qty})` : ""}.`);
      }
    }
    // Added items
    for (const c of cur) {
      const key = norm(c.description);
      if (key && !origByDesc.has(key)) {
        const qty = c.store_qty + c.shop_qty;
        lines.push(`Added "${c.description}"${c.sku ? ` [SKU ${c.sku}]` : ""}${qty ? ` (qty ${qty})` : ""}.`);
      }
    }
    // Changed items (matched by description)
    for (const o of orig) {
      const key = norm(o.description);
      const c = key ? curByDesc.get(key) : null;
      if (!c) continue;
      if (o.sku !== c.sku && (o.sku || c.sku)) {
        lines.push(`"${o.description}": SKU corrected${o.sku ? ` from ${o.sku}` : ""} to ${c.sku || "(blank)"}.`);
      }
      const oq = o.store_qty + o.shop_qty;
      const cq = c.store_qty + c.shop_qty;
      if (oq !== cq) {
        lines.push(`"${o.description}": qty ${oq} → ${cq}.`);
      }
      if (o.unit_price !== c.unit_price && (o.unit_price || c.unit_price)) {
        lines.push(`"${o.description}": price $${o.unit_price.toFixed(2)} → $${c.unit_price.toFixed(2)}.`);
      }
      if (o.colour !== c.colour && (o.colour || c.colour)) {
        lines.push(`"${o.description}": colour ${o.colour || "(blank)"} → ${c.colour || "(blank)"}.`);
      }
    }

    if (lines.length === 0) {
      return Response.json({
        success: true,
        approved: !!approve,
        note: null,
        reason: "No changes detected between the advisor's original output and the edited list.",
      });
    }

    // Enrich with renovation_type for pattern recognition across jobs.
    let reno = "";
    if (list.quote_id) {
      try {
        const q = await base44.asServiceRole.entities.Quote.get(list.quote_id);
        if (q?.renovation_type) reno = q.renovation_type;
      } catch {
        // best-effort
      }
    }

    const header = `PM edit feedback for ${reno ? `${reno} ` : ""}job ${list.quote_number || list.customer_name} (list ${list.id}):`;
    const noteText = `${header}\n${lines.join("\n")}`;

    await base44.asServiceRole.entities.AgentLearningNote.create({
      agent_name: "rough_materials_advisor",
      note: noteText,
      is_active: true,
      created_by_email: user.email,
    });

    await base44.asServiceRole.entities.RoughMaterialList.update(list_id, {
      learnings_captured_at: new Date().toISOString(),
    });

    return Response.json({ success: true, approved: !!approve, note: noteText, changes: lines.length });
  } catch (e) {
    return Response.json(
      { error: "Failed to capture learnings", details: (e as Error).message },
      { status: 500 }
    );
  }
});