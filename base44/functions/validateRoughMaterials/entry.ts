import { createClientFromRequest } from "npm:@base44/sdk@0.8.31";
import { validateRoughMaterialsList } from "../../shared/roughMaterialConfidence.ts";

// Pre-save / on-demand validation for rough material lists. Returns a structured
// pass/warn/fail per rule plus a per-item confidence tally. The advisor calls this
// before saveRoughMaterials (passing { materials, renovation_type }); the summary
// calls it with { list_id } to render the checklist against the saved list.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({} as any));
    const { list_id, materials: inputMaterials, renovation_type: inputReno } = body;

    let materials = Array.isArray(inputMaterials) ? inputMaterials : null;
    let reno = inputReno || "";

    if (!materials && list_id) {
      const items = await base44.asServiceRole.entities.RoughMaterialItem.filter(
        { list_id },
        "sort_order",
        500
      );
      materials = items;
      if (!reno) {
        try {
          const list = await base44.asServiceRole.entities.RoughMaterialList.get(list_id);
          if (list?.quote_id) {
            const q = await base44.asServiceRole.entities.Quote.get(list.quote_id);
            if (q?.renovation_type) reno = q.renovation_type;
          }
        } catch {
          // best-effort
        }
      }
    }

    if (!materials || !Array.isArray(materials) || materials.length === 0) {
      return Response.json(
        { error: "Provide a non-empty materials array or a valid list_id." },
        { status: 400 }
      );
    }

    const report = validateRoughMaterialsList(materials, reno);
    return Response.json(report);
  } catch (e) {
    return Response.json(
      { error: "Validation failed", details: (e as Error).message },
      { status: 500 }
    );
  }
});