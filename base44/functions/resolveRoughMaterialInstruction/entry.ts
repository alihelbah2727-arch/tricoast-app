import { createClientFromRequest } from "npm:@base44/sdk@0.8.31";

// Confirms or discards an instruction the Rough Materials Advisor drafted in the
// PM chat. Three choices:
//   replace   - archive the conflicting rules and put this one in effect
//   keep_both - put this one in effect alongside the existing rules
//   discard   - archive the proposal, changing nothing that is in effect
// Only an Active instruction is ever applied by a generation run.
const ALLOWED_ROLES = [
  "admin",
  "project_manager",
  "senior_project_manager",
  "operations_manager",
  "data_admin",
];

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (!ALLOWED_ROLES.includes(user.role)) {
      return Response.json({ error: "You do not have permission to change the advisor's instructions." }, { status: 403 });
    }

    const body = await req.json().catch(() => ({} as any));
    const instructionId = body?.instruction_id;
    const action = body?.action;
    if (!instructionId) return Response.json({ error: "instruction_id is required" }, { status: 400 });
    if (!["replace", "keep_both", "discard"].includes(action)) {
      return Response.json({ error: "action must be replace, keep_both or discard" }, { status: 400 });
    }

    const proposal = await base44.asServiceRole.entities.RoughMaterialInstruction.get(instructionId)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!proposal) return Response.json({ error: "Proposed instruction not found" }, { status: 404 });
    if (proposal.status !== "Proposed") {
      return Response.json({ error: "This instruction has already been decided." }, { status: 409 });
    }

    const decided = {
      decided_by_email: user.email || "",
      decided_by_name: user.full_name || user.email || "",
      decided_at: new Date().toISOString(),
    };

    if (action === "discard") {
      const archived = await base44.asServiceRole.entities.RoughMaterialInstruction.update(instructionId, {
        status: "Archived",
        resolution: "Discarded by the PM",
        ...decided,
      });
      return Response.json({ success: true, action, instruction: archived });
    }

    const conflictIds = (proposal.conflicts || [])
      .map((c: any) => c?.instruction_id)
      .filter(Boolean);

    if (action === "replace" && conflictIds.length > 0) {
      await base44.asServiceRole.entities.RoughMaterialInstruction.bulkUpdate(
        conflictIds.map((id: string) => ({
          id,
          status: "Archived",
          resolution: `Replaced by: ${proposal.instruction}`,
          ...decided,
        }))
      );
    }

    const activated = await base44.asServiceRole.entities.RoughMaterialInstruction.update(instructionId, {
      status: "Active",
      resolution: action === "replace" && conflictIds.length > 0
        ? "Replaced the conflicting instruction(s)"
        : "Added alongside the existing instructions",
      supersedes_id: action === "replace" ? (conflictIds[0] || "") : "",
      ...decided,
    });

    return Response.json({ success: true, action, instruction: activated });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}