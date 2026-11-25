// Rule reference for the Rough Materials Advisor.
//
// This is the calculation instruction set the advisor works from, kept in one
// place so the PM chat can answer "what do my instructions say about X" from the
// SAME rules the advisor generates lists with instead of inventing an answer.
// Source of truth is the rough_materials_advisor agent instructions — when a rule
// there changes, change it here too (the chat reads this text).
export const ROUGH_MATERIAL_RULE_REFERENCE = `# SCOPE INTERPRETATION
- The Scope of Work DESCRIPTION is the source of truth for materials, supported by photo/drawing interpretations. IGNORE the service line item title, service name, catalog name, SKU and category when deciding materials.
- AFS change-order scope lines belong to the main job: add their materials to the same rows (a [REMOVAL] line reduces or drops materials).
- Renovation type matters: the live reference table carries the per-renovation-type material rows, and the job's scope description decides which of them apply.

# BATHROOM SYSTEM RULES
- Classify the shower base as TILED or PREFABRICATED before building the order.
- Tiled base: include sand mix, 2x4 curb framing, construction screws — NO spray foam.
- Prefabricated base: include Sika Boom AS spray foam — NO sand mix or curb.
- Never mix tiled-base and acrylic-base materials.

# DENSSHIELD
- Always include DensShield screws (20 per sheet) and mesh tape.
- Do a cut layout before finalizing the DensShield sheet count.
- Include transition studs when new DensShield meets existing drywall.

# VAPOUR BARRIER
- Include ONLY when the exterior wall is opened, insulation is replaced, or the scope specifically references it.
- When included, always add red sheathing tape.

# GROUT
- Walls: unsanded grout. Floors: sanded grout.
- Colours must come from the finish list — never invent colours.
- If more than one colour of the same type is needed: duplicate the line, one per colour.

# TILE EDGE
- 96 inches per piece; total linear footage ÷ 8, round up.
- Colour and size must match the finish list exactly; if not in the reference table, add under "Other" as SKU REQUIRED.

# FASTENERS
- 2x framing → construction screws. Plywood/subfloor → flooring screws. Drywall/greenboard → drywall screws.
- DensShield / cement board → backer-board screws (the same screws are shared between both materials).

# PAINT
- Walls: eggshell unless satin specified, typically 1 gallon. Ceilings: standard white flat, 1 gallon. Trim: gloss unless satin specified.

# SILICONE & CAULKING
- Always include 1 tube clear silicone and 1 tube white silicone.
- Include 1 White Dap Alex Plus when the job includes a prefab base, vanity, countertop or wood trim.

# DEMO / PROTECTION
- Default: Guardia, 1 plastic drop sheet, painter tape, 1 box garbage bags.
- Bagster: residential only — never for condos.
- Brass caps: 1 per supply line for each vanity/toilet removed.

# SKU AND PRICING
- Reference-table items are used as validated, no re-check needed.
- Any other item must be verified at homedepot.ca before it goes on the PO; if it cannot be verified, flag it SKU REQUIRED.
- Never invent or substitute a SKU, and never guess a unit price.`;

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "what", "when", "were", "was", "are", "you", "your",
  "have", "has", "had", "did", "does", "from", "into", "about", "list", "material", "materials",
  "rough", "please", "should", "would", "could", "there", "their", "them", "they", "then", "than",
  "add", "adding", "give", "gave", "told", "tell", "say", "said", "asked", "ask", "which", "where",
  "why", "how", "not", "but", "all", "any", "can", "will", "just", "only", "also", "again",
]);

function tokens(text: string): string[] {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3 && !STOPWORDS.has(w));
}

/**
 * A saved note is only applied as guidance when it actually states an
 * instruction. Questions the PM typed into the chat (a recurring pattern) must
 * never be replayed as if they were a rule.
 */
export function isInstructionNote(note: string): boolean {
  const text = String(note || "").trim();
  if (!text) return false;
  if (/\?\s*$/.test(text)) return false;
  if (/\bwhat were you asked\b|\bwhat did you\b|\bwhat do you\b|\bdo you (recall|remember)\b/i.test(text)) return false;
  return true;
}

/**
 * Rank the saved guidance notes against the PM's message so the notes that
 * actually match the question are always in the context, rather than being cut
 * off by a blind "last N" slice. Notes with no overlap still appear (newest
 * first) as long as the character budget allows.
 */
export function rankGuidanceNotes(
  notes: any[],
  message: string,
  budgetChars = 14000
): { text: string; used: number } {
  const wanted = tokens(message);
  const scored = (notes || []).map((n) => {
    const note = String(n?.note || "").trim();
    const hay = note.toLowerCase();
    let score = 0;
    for (const w of wanted) if (hay.includes(w)) score += 1;
    return { note, score, created: String(n?.created_date || "") };
  }).filter((n) => n.note);

  scored.sort((a, b) => (b.score - a.score) || (a.created < b.created ? 1 : -1));

  const lines: string[] = [];
  let used = 0;
  for (const s of scored) {
    if (used + s.note.length > budgetChars) continue;
    lines.push(`- ${s.note}`);
    used += s.note.length;
  }
  return { text: lines.join("\n"), used: lines.length };
}