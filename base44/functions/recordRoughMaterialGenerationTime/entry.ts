import { createClientFromRequest } from "npm:@base44/sdk@0.8.31";

// Records how long the Rough Materials Advisor took to generate a saved list.
// Runs as the service role so it can update the list regardless of the caller's
// RLS (sales reps can't update RoughMaterialList directly). Only writes the
// generation_duration_seconds field.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { list_id, duration_seconds } = await req.json().catch(() => ({} as any));
    if (!list_id) {
      return Response.json({ error: "list_id is required" }, { status: 400 });
    }

    const dur = Math.max(0, Math.round(Number(duration_seconds) || 0));

    await base44.asServiceRole.entities.RoughMaterialList.update(list_id, {
      generation_duration_seconds: dur,
    });

    return Response.json({
      success: true,
      list_id,
      generation_duration_seconds: dur,
    });
  } catch (e) {
    return Response.json(
      { error: "Failed to record generation duration", details: (e as Error).message },
      { status: 500 }
    );
  }
});