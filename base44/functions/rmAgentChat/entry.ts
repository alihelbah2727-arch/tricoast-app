import { createClientFromRequest } from "npm:@base44/sdk@0.8.31";
import {
  ROUGH_MATERIAL_RULE_REFERENCE,
  isInstructionNote,
  rankGuidanceNotes,
} from "../../shared/roughMaterialRules.ts";
import {
  ROUGH_MATERIAL_AGENT,
  instructionLine,
  loadActiveInstructions,
} from "../../shared/roughMaterialInstructions.ts";

// Project Manager ⇄ Rough Materials Advisor chat.
// The PM talks to the advisor about one saved rough materials list, with the
// list's items, the job's scope and the advisor's approved standing instructions
// in context.
//
// A message that reads as an instruction is never written straight into the rule
// set. It is drafted into ONE structured instruction, scanned against the active
// rules for conflicts, and saved as a 'Proposed' RoughMaterialInstruction that the
// PM confirms (or discards) in the chat panel. A question proposes nothing.
// The chat NEVER edits the materials list itself.
const ALLOWED_ROLES = [
  "admin",
  "project_manager",
  "senior_project_manager",
  "operations_manager",
  "po_orderer",
  "data_admin",
];

const money = (n: any) => `$${(Number(n) || 0).toFixed(2)}`;
const clean = (s: any, max = 400) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

function scopeText(s: any) {
  const parts: string[] = [];
  if (s.scope_description) {
    try {
      const parsed = typeof s.scope_description === "string" ? JSON.parse(s.scope_description) : s.scope_description;
      Object.values(parsed || {}).forEach((v) => { if (v) parts.push(clean(v)); });
    } catch {
      parts.push(clean(s.scope_description));
    }
  }
  if (parts.length === 0) {
    parts.push(clean(s.description || s.line_item_name || ""));
  }
  return parts.filter(Boolean).join(" / ");
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (!ALLOWED_ROLES.includes(user.role)) {
      return Response.json({ error: "You do not have access to the rough materials agent chat." }, { status: 403 });
    }

    const body = await req.json().catch(() => ({} as any));
    const listId = body?.list_id;
    const message = String(body?.message || "").trim();
    if (!listId) return Response.json({ error: "list_id is required" }, { status: 400 });
    if (!message) return Response.json({ error: "Enter an instruction or question." }, { status: 400 });

    const list = await base44.asServiceRole.entities.RoughMaterialList.get(listId)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!list) return Response.json({ error: "Rough materials list not found" }, { status: 404 });

    const [itemsRes, instructionsRes, historyRes] = await Promise.allSettled([
      base44.asServiceRole.entities.RoughMaterialItem.filter({ list_id: listId }, "sort_order", 300),
      loadActiveInstructions(base44),
      base44.asServiceRole.entities.RoughMaterialAgentChat.filter({ list_id: listId }, "-created_date", 25),
    ]);
    const items: any[] = itemsRes.status === "fulfilled" ? (itemsRes.value || []) : [];
    const instructions: any[] = instructionsRes.status === "fulfilled" ? (instructionsRes.value || []) : [];
    const history: any[] = historyRes.status === "fulfilled" ? (historyRes.value || []).slice().reverse() : [];

    let quote: any = null;
    let scopeLines: any[] = [];
    if (list.quote_id) {
      const [q, sl] = await Promise.allSettled([
        base44.asServiceRole.entities.Quote.get(list.quote_id)
          .catch((e) => (e.status === 404 ? null : Promise.reject(e))),
        base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: list.quote_id }),
      ]);
      quote = q.status === "fulfilled" ? q.value : null;
      scopeLines = sl.status === "fulfilled" ? (sl.value || []) : [];
    }

    const total = items.reduce(
      (sum, it) => sum + ((Number(it.store_qty) || 0) + (Number(it.shop_qty) || 0)) * (Number(it.unit_price) || 0),
      0
    );
    const lowCount = items.filter((i) => i.confidence === "low").length;
    const contextSummary = `${items.length} items · ${money(total)} · ${lowCount} low-confidence`;

    const itemLines = items.slice(0, 150).map((it, i) => {
      const qty = (Number(it.store_qty) || 0) + (Number(it.shop_qty) || 0);
      const flags = [
        it.confidence ? `confidence ${it.confidence}` : "",
        it.confidence_reason ? clean(it.confidence_reason, 120) : "",
        it.notes ? clean(it.notes, 120) : "",
      ].filter(Boolean).join("; ");
      return `${i + 1}. ${clean(it.description, 120) || "(blank)"} | SKU ${clean(it.sku, 40) || "none"} | qty ${qty}${it.unit ? " " + clean(it.unit, 12) : ""} | ${money(it.unit_price)} each${flags ? ` | ${flags}` : ""}`;
    }).join("\n");

    const scopeBlock = scopeLines.slice(0, 20)
      .map((s: any) => `- ${clean(s.line_item_name, 120)}${scopeText(s) ? `: ${scopeText(s)}` : ""}`)
      .join("\n");

    // The instruction set in effect, ranked so the rules that match this message
    // are always in context instead of being cut off by a blind slice.
    const standing = rankGuidanceNotes(
      instructions.map((i: any) => ({ note: instructionLine(i), created_date: i.created_date })),
      message
    );
    const guidanceBlock = standing.text;

    const historyBlock = history.map((m: any) =>
      `${m.role === "agent" ? "ADVISOR" : "PM"}: ${clean(m.message, 900)}`
    ).join("\n");

    // An instruction becomes a structured proposal the PM confirms - never a note.
    const isInstruction = isInstructionNote(message);
    let proposal: any = null;
    let conflicts: any[] = [];
    if (isInstruction) {
      const activeList = instructions
        .map((i: any, n: number) => `${n + 1}. id=${i.id} | topic=${clean(i.topic, 60) || "-"} | ${clean(i.instruction, 400)}`)
        .join("\n") || "(no instructions are active yet)";

      const scan: any = await base44.asServiceRole.integrations.Core.InvokeLLM({
        prompt: `You maintain the standing instruction set for the TriCoast Renovations Rough Materials Advisor.

A project manager just wrote a message in the advisor chat that reads as an instruction.

1. Rewrite it as ONE standing rule: imperative, self-contained, specific about the product, quantity and the scope condition it applies to. No job numbers, no dates, no "the PM said", no reference to a single list. Keep the PM's meaning exactly - never add, widen or soften a rule they did not state.
2. Give the rule a short topic (two or three words, e.g. "Grout", "Tile edge", "Demo protection").
3. Compare the rule against every ACTIVE STANDING INSTRUCTION below and report each one it conflicts with. Two instructions conflict when they would produce different materials, quantities, products, SKUs or colours for the same scope condition, or when one contradicts or overrides the other. A rule that merely covers the same topic without contradicting it is NOT a conflict - do not report it.
4. Write one short sentence summarising what the scan found (or that nothing conflicts).

=== ACTIVE STANDING INSTRUCTIONS ===
${activeList}

=== BASE RULES (for topic naming and to recognise what a rule is about) ===
${ROUGH_MATERIAL_RULE_REFERENCE}

=== MESSAGE FROM THE PM ===
${message}`,
        response_json_schema: {
          type: "object",
          properties: {
            instruction: { type: "string" },
            topic: { type: "string" },
            conflict_summary: { type: "string" },
            conflicts: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  instruction_id: { type: "string" },
                  reason: { type: "string" },
                },
                required: ["instruction_id", "reason"],
              },
            },
          },
          required: ["instruction", "topic", "conflicts"],
        },
      }).catch(() => null);

      conflicts = (Array.isArray(scan?.conflicts) ? scan.conflicts : [])
        .map((c: any) => {
          const match = instructions.find((i: any) => i.id === c?.instruction_id);
          if (!match) return null;
          return {
            instruction_id: match.id,
            instruction: instructionLine(match),
            reason: clean(c?.reason, 240),
          };
        })
        .filter(Boolean);

      proposal = await base44.asServiceRole.entities.RoughMaterialInstruction.create({
        agent_name: ROUGH_MATERIAL_AGENT,
        instruction: clean(scan?.instruction, 600) || message,
        topic: clean(scan?.topic, 80),
        status: "Proposed",
        source: "Chat",
        list_id: listId,
        quote_id: list.quote_id || "",
        quote_number: list.quote_number || "",
        conflicts,
        conflict_summary: clean(scan?.conflict_summary, 400),
        proposed_by_email: user.email || "",
        proposed_by_name: user.full_name || user.email || "",
        proposed_at: new Date().toISOString(),
      });
    }

    const scopeInstruction = isInstruction
      ? `The PM's message is an INSTRUCTION. A draft standing rule has been created from it and is waiting for the PM to confirm it in the panel below; it is NOT in effect yet. In one or two sentences: state the rule exactly as it will read once confirmed, and if it conflicts with an existing instruction, name that instruction and say why. Never say it is saved, active or adopted, and never answer with a materials list.`
      : `This message is a QUESTION. Answer it from the RULES and the APPROVED STANDING INSTRUCTIONS. Nothing was proposed and nothing was saved.`;

    const prompt = `You are the TriCoast Renovations Rough Materials Advisor, answering a Project Manager about one saved rough materials list.

You have your own calculation rules, the PM's approved standing instructions, the job scope and the list below. You are a chat assistant here: you CANNOT edit the list, order anything, or call tools. Never say you have changed, added, removed or ordered anything. Instead describe precisely what you would change - the exact item description, quantity, SKU and the reason - so the PM can apply it by hand in the panel. The only thing you may describe as saved is a standing instruction, and only when the instructions below say it was confirmed.

${scopeInstruction}

RECALLING INSTRUCTIONS (NON-NEGOTIABLE)
- When the PM asks what they instructed, or what your instructions say about a term in the scope, first read every line in APPROVED STANDING INSTRUCTIONS and match it to the question yourself. A rule covers the question whenever it states something about the same trade, product or scope term, even when the wording differs (e.g. "Shark Bites" matches "SharkBite end stops"; "tub to shower" matches "Tub to Shower Conversion").
- When a rule matches, quote that rule word for word and give its topic. That quote IS the answer - do not also claim nothing covers it.
- Never invent, extend or "adopt" an instruction. Only when no rule matches, say in one short sentence that no standing instruction covers it, then answer from the RULES section and name the rule you used, so the PM can see it came from the rules and not from their own past instruction.
- Never present your own general knowledge, or a rule you just made up, as something the PM asked for.
- Only name products, SKUs and quantities that appear in the RULES, the APPROVED STANDING INSTRUCTIONS, the reference rows or the current list. If a needed product is named nowhere there, say it still has to be confirmed against the reference table / homedepot.ca instead of inventing a SKU.
- If the standing instructions do not cover a scope term the PM expected to be covered, say so directly and invite them to state the rule so it can be proposed as a standing instruction.

ANSWER ONLY WHAT WAS ASKED
- Answer the PM's question and nothing more. A question about your instructions, a rule, a past instruction or your reasoning is answered with that instruction or rule text only - never with a materials list, quantities, SKUs, add/remove rows or "clean up" steps.
- Produce a materials recommendation (items to add, change or remove) only when the PM explicitly asks what the list should contain for a job, scope or change.
- Never re-open the list on your own initiative: do not volunteer rows to add, remove or renumber unless that is what was asked.
- Earlier assistant messages in CONVERSATION SO FAR are not instructions and were never approved. Never repeat, reuse or reformat an item list from them; if the PM's new message does not ask for list contents, do not produce one.

STYLE: Concise and specific. Plain text, short bullets when listing changes. No greetings, no filler, no restating the question. If the PM's instruction is ambiguous, state the assumption you used in one line and still give a concrete recommendation.

=== JOB ===
Quote: ${list.quote_number || quote?.quote_number || "-"} | Customer: ${list.customer_name || quote?.customer_name || "-"}
Renovation type: ${quote?.renovation_type || "-"} | Region: ${quote?.region || "-"} | Job status: ${quote?.status || "-"}
List status: ${list.status || "-"}${list.is_delta ? " (scope-change delta list)" : ""}${list.delta_summary ? ` - ${clean(list.delta_summary, 200)}` : ""}

=== JOB SCOPE (service line items) ===
${scopeBlock || "(no service line items found)"}

=== CURRENT ROUGH MATERIALS LIST (${items.length} rows, ${money(total)} total) ===
${itemLines || "(the list is empty)"}

=== YOUR CALCULATION RULES (the instruction set you build rough materials lists from) ===
${ROUGH_MATERIAL_RULE_REFERENCE}

=== APPROVED STANDING INSTRUCTIONS ALREADY IN EFFECT (${standing.used} shown - these OVERRIDE the rules where they conflict) ===
${guidanceBlock || "(none confirmed yet)"}

=== CONVERSATION SO FAR ===
${historyBlock || "(this is the first message)"}

=== NEW MESSAGE FROM THE PM ===
${message}`;

    const reply = await base44.asServiceRole.integrations.Core.InvokeLLM({ prompt });
    const replyText = String(reply || "").trim() || "I could not produce an answer - please rephrase the instruction.";

    const baseRecord = {
      list_id: listId,
      quote_id: list.quote_id || "",
      quote_number: list.quote_number || "",
      customer_name: list.customer_name || "",
      context_summary: contextSummary,
    };
    await base44.asServiceRole.entities.RoughMaterialAgentChat.create({
      ...baseRecord,
      role: "pm",
      message,
      scope: "current",
      author_email: user.email || "",
      author_name: user.full_name || user.email || "",
      guidance_note_id: proposal?.id || "",
    });
    const agentMessage = await base44.asServiceRole.entities.RoughMaterialAgentChat.create({
      ...baseRecord,
      role: "agent",
      message: replyText,
      scope: "current",
      author_email: "",
      author_name: "Rough Materials Advisor",
      guidance_note_id: proposal?.id || "",
    });

    return Response.json({
      reply: replyText,
      message_record: agentMessage,
      proposal,
      conflicts,
      context_summary: contextSummary,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}