import { createClientFromRequest } from "npm:@base44/sdk@0.8.31";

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
      base44.asServiceRole.entities.AgentLearningNote.filter({ agent_name: AGENT, is_active: true }),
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

    const guidanceBlock = notes.slice(-30).map((n: any) => `- ${clean(n.note, 500)}`).join("\n");

    const historyBlock = history.map((m: any) =>
      `${m.role === "agent" ? "ADVISOR" : "PM"}: ${clean(m.message, 900)}`
    ).join("\n");

    // Ongoing guidance: persist as an advisor learning note so future runs apply it.
    let guidanceNoteId: string | null = null;
    if (scope === "guidance") {
      const stamp = new Date().toISOString().slice(0, 10);
      const note = await base44.asServiceRole.entities.AgentLearningNote.create({
        agent_name: AGENT,
        is_active: true,
        created_by_email: user.email || "",
        note: `PM guidance — ${list.quote_number || ""} ${list.customer_name || ""} (${stamp}): ${message}`,
      });
      guidanceNoteId = note?.id || null;
    }

    const scopeInstruction = scope === "guidance"
      ? `The PM marked this message as ONGOING GUIDANCE. It has already been saved to your standing guidance notes, so you will apply it to future rough materials lists as well as this one. Confirm in one short sentence what standing change you have now adopted, then answer.`
      : `The PM marked this message as applying to THIS LIST ONLY. Nothing is saved to your standing guidance; do not claim anything was saved permanently.`;

    const prompt = `You are the TriCoast Renovations Rough Materials Advisor, answering a Project Manager about one saved rough materials list.

You have the list, the job scope, and your saved guidance notes below. You are a chat assistant here: you CANNOT edit the list, order anything, or call tools. Never say you have changed, added, removed, saved or ordered anything. Instead describe precisely what you would change — the exact item description, quantity, SKU and the reason — so the PM can apply it by hand in the panel.

${scopeInstruction}

STYLE: Concise and specific. Plain text, short bullets when listing changes. No greetings, no filler, no restating the question. If the PM's instruction is ambiguous, state the assumption you used in one line and still give a concrete recommendation.

=== JOB ===
Quote: ${list.quote_number || quote?.quote_number || "—"} | Customer: ${list.customer_name || quote?.customer_name || "—"}
Renovation type: ${quote?.renovation_type || "—"} | Region: ${quote?.region || "—"} | Job status: ${quote?.status || "—"}
List status: ${list.status || "—"}${list.is_delta ? " (scope-change delta list)" : ""}${list.delta_summary ? ` — ${clean(list.delta_summary, 200)}` : ""}

=== JOB SCOPE (service line items) ===
${scopeBlock || "(no service line items found)"}

=== CURRENT ROUGH MATERIALS LIST (${items.length} rows, ${money(total)} total) ===
${itemLines || "(the list is empty)"}

=== SAVED GUIDANCE NOTES ALREADY IN EFFECT ===
${guidanceBlock || "(none)"}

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
      guidance_saved: scope === "guidance",
      guidance_note_id: guidanceNoteId,
      context_summary: contextSummary,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}