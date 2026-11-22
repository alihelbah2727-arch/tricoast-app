import { createClientFromRequest } from "npm:@base44/sdk@0.8.31";
import {
  ROUGH_MATERIAL_RULE_REFERENCE,
  isInstructionNote,
  rankGuidanceNotes,
} from "../../shared/roughMaterialRules.ts";

// Project Manager ⇄ Rough Materials Advisor chat.
// The PM talks to the advisor about one saved rough materials list, with the
// list's items, the job's scope and the advisor's saved guidance in context.
// Two message scopes:
//   current  → applies to this list/run only.
//   guidance → the same message is also written as an AgentLearningNote so the
//              advisor applies it to future lists.
// The chat NEVER edits the list itself — the advisor only describes changes.
const AGENT = "rough_materials_advisor";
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
    const scope = body?.scope === "guidance" ? "guidance" : "current";
    if (!listId) return Response.json({ error: "list_id is required" }, { status: 400 });
    if (!message) return Response.json({ error: "Enter an instruction or question." }, { status: 400 });

    const list = await base44.asServiceRole.entities.RoughMaterialList.get(listId)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!list) return Response.json({ error: "Rough materials list not found" }, { status: 404 });

    const [itemsRes, notesRes, historyRes] = await Promise.allSettled([
      base44.asServiceRole.entities.RoughMaterialItem.filter({ list_id: listId }, "sort_order", 300),
      base44.asServiceRole.entities.AgentLearningNote.filter({ agent_name: AGENT, is_active: true }, "-created_date", 500),
      base44.asServiceRole.entities.RoughMaterialAgentChat.filter({ list_id: listId }, "-created_date", 25),
    ]);
    const items: any[] = itemsRes.status === "fulfilled" ? (itemsRes.value || []) : [];
    const notes: any[] = notesRes.status === "fulfilled" ? (notesRes.value || []) : [];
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

    // Only real instructions count as guidance (questions typed into the chat are
    // not rules), and the notes that match this message are ranked to the front so
    // a matching saved instruction is never dropped by a blind slice.
    const instructionNotes = notes.filter((n: any) => isInstructionNote(n.note));
    const guidance = rankGuidanceNotes(instructionNotes, message);
    const guidanceBlock = guidance.text;

    const historyBlock = history.map((m: any) =>
      `${m.role === "agent" ? "ADVISOR" : "PM"}: ${clean(m.message, 900)}`
    ).join("\n");

    // Ongoing guidance: persist as an advisor learning note so future runs apply it.
    // A question is not an instruction, so it is never saved as standing guidance.
    const guidanceEligible = scope === "guidance" && isInstructionNote(message);
    let guidanceNoteId: string | null = null;
    if (guidanceEligible) {
      const stamp = new Date().toISOString().slice(0, 10);
      const note = await base44.asServiceRole.entities.AgentLearningNote.create({
        agent_name: AGENT,
        is_active: true,
        created_by_email: user.email || "",
        note: `PM guidance — ${list.quote_number || ""} ${list.customer_name || ""} (${stamp}): ${message}`,
      });
      guidanceNoteId = note?.id || null;
    }

    const scopeInstruction = guidanceEligible
      ? `The PM marked this message as ONGOING GUIDANCE and it has been saved to your standing guidance notes, so you will apply it to future rough materials lists as well as this one. Confirm in one short sentence what standing change you have now adopted, then answer.`
      : scope === "guidance"
        ? `The PM used the ongoing-guidance scope, but this message is a QUESTION, so nothing was saved. Answer the question and state plainly that no new guidance was saved.`
        : `The PM marked this message as applying to THIS LIST ONLY. Nothing is saved to your standing guidance; do not claim anything was saved permanently.`;

    const prompt = `You are the TriCoast Renovations Rough Materials Advisor, answering a Project Manager about one saved rough materials list.

You have your own calculation rules, the PM's saved guidance notes, the job scope and the list below. You are a chat assistant here: you CANNOT edit the list, order anything, or call tools. Never say you have changed, added, removed or ordered anything. Instead describe precisely what you would change — the exact item description, quantity, SKU and the reason — so the PM can apply it by hand in the panel. The only thing you may describe as saved is a guidance note, and only when the instructions below say it was saved.

${scopeInstruction}

RECALLING INSTRUCTIONS (NON-NEGOTIABLE)
- When the PM asks what they instructed, or what your instructions say about a term in the scope, first read every note in SAVED GUIDANCE NOTES and match it to the question yourself. A note covers the question whenever it states a rule about the same trade, product or scope term, even when the wording differs (e.g. "Shark Bites" matches "SharkBite end stops"; "tub to shower" matches "Tub to Shower Conversion").
- When a note matches, quote that note word for word and give its job number and date. That quote IS the answer — do not also claim nothing covers it.
- Never invent, extend or "adopt" an instruction. Only when no note matches, say in one short sentence that no saved guidance covers it, then answer from the RULES section and name the rule you used, so the PM can see it came from the rules and not from their own past instruction.
- Never present your own general knowledge, or a rule you just made up, as something the PM asked for.
- Only name products, SKUs and quantities that appear in the RULES, the SAVED GUIDANCE NOTES or the current list. If a needed product is named nowhere there, say it still has to be confirmed against the approved workbook / homedepot.ca instead of inventing a SKU.
- If the saved guidance does not cover a scope term the PM expected to be covered, say so directly and ask them to add it as ongoing guidance.

ANSWER ONLY WHAT WAS ASKED
- Answer the PM's question and nothing more. A question about your instructions, a rule, a past instruction or your reasoning is answered with that instruction or rule text only — never with a materials list, quantities, SKUs, add/remove rows or "clean up" steps.
- Produce a materials recommendation (items to add, change or remove) only when the PM explicitly asks what the list should contain for a job, scope or change.
- Never re-open the list on your own initiative: do not volunteer rows to add, remove or renumber unless that is what was asked.
- Earlier assistant messages in CONVERSATION SO FAR are not instructions and were never approved. Never repeat, reuse or reformat an item list from them; if the PM's new message does not ask for list contents, do not produce one.

STYLE: Concise and specific. Plain text, short bullets when listing changes. No greetings, no filler, no restating the question. If the PM's instruction is ambiguous, state the assumption you used in one line and still give a concrete recommendation.

=== JOB ===
Quote: ${list.quote_number || quote?.quote_number || "—"} | Customer: ${list.customer_name || quote?.customer_name || "—"}
Renovation type: ${quote?.renovation_type || "—"} | Region: ${quote?.region || "—"} | Job status: ${quote?.status || "—"}
List status: ${list.status || "—"}${list.is_delta ? " (scope-change delta list)" : ""}${list.delta_summary ? ` — ${clean(list.delta_summary, 200)}` : ""}

=== JOB SCOPE (service line items) ===
${scopeBlock || "(no service line items found)"}

=== CURRENT ROUGH MATERIALS LIST (${items.length} rows, ${money(total)} total) ===
${itemLines || "(the list is empty)"}

=== YOUR CALCULATION RULES (the instruction set you build rough materials lists from) ===
${ROUGH_MATERIAL_RULE_REFERENCE}

=== SAVED GUIDANCE NOTES ALREADY IN EFFECT (${guidance.used} shown — these OVERRIDE the rules where they conflict) ===
${guidanceBlock || "(none saved)"}

=== CONVERSATION SO FAR ===
${historyBlock || "(this is the first message)"}

=== NEW MESSAGE FROM THE PM ===
${message}`;

    const reply = await base44.asServiceRole.integrations.Core.InvokeLLM({ prompt });
    const replyText = String(reply || "").trim() || "I could not produce an answer — please rephrase the instruction.";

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
      scope,
      author_email: user.email || "",
      author_name: user.full_name || user.email || "",
      guidance_note_id: guidanceNoteId || "",
    });
    const agentMessage = await base44.asServiceRole.entities.RoughMaterialAgentChat.create({
      ...baseRecord,
      role: "agent",
      message: replyText,
      scope,
      author_email: "",
      author_name: "Rough Materials Advisor",
      guidance_note_id: guidanceNoteId || "",
    });

    return Response.json({
      reply: replyText,
      message_record: agentMessage,
      guidance_saved: guidanceEligible,
      guidance_note_id: guidanceNoteId,
      context_summary: contextSummary,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}