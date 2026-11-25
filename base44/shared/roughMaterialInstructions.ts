// Standing instruction set for the Rough Materials Advisor.
//
// The advisor no longer grows a pile of free-text learning notes: every standing
// rule it follows is one RoughMaterialInstruction record that moves from
// 'Proposed' (drafted in the PM chat, awaiting the PM's confirmation) to 'Active'
// (in effect for every future run). Only Active records are ever applied, and the
// same block is injected into a generation run so a confirmed rule cannot be
// missed by an agent that forgets to query.

export const ROUGH_MATERIAL_AGENT = "rough_materials_advisor";

/** The instructions currently in effect, newest first. */
export async function loadActiveInstructions(base44: any, limit = 500): Promise<any[]> {
  const rows = await base44.asServiceRole.entities.RoughMaterialInstruction
    .filter({ agent_name: ROUGH_MATERIAL_AGENT, status: "Active" }, "-created_date", limit)
    .catch(() => []);
  return Array.isArray(rows) ? rows : [];
}

/** One instruction as a single readable line: "[Grout] Walls use unsanded grout." */
export function instructionLine(instruction: any): string {
  const topic = String(instruction?.topic || "").trim();
  const text = String(instruction?.instruction || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  return topic ? `[${topic}] ${text}` : text;
}

/**
 * The block appended to a generation kickoff so the run starts from the PM's
 * confirmed rules, not only from whatever the agent chose to look up.
 */
export function buildInstructionBlock(instructions: any[]): string {
  const lines = (instructions || []).map(instructionLine).filter(Boolean);
  if (!lines.length) return "";
  return [
    "=== APPROVED STANDING INSTRUCTIONS (confirmed by the PM - these OVERRIDE the rules below wherever they conflict) ===",
    ...lines.map((line, i) => `${i + 1}. ${line}`),
    "=== END STANDING INSTRUCTIONS ===",
  ].join("\n");
}