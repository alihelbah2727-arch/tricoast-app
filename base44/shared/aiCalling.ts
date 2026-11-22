/**
 * Shared helpers for the AI Lead Calling feature.
 *
 * Used by the backend functions in base44/functions/* that drive Vapi calls,
 * eligibility, routing, webhook processing, scoring, and retry rules.
 */

import { secrets } from "base44:runtime";
import { autoAssignRep } from "./autoAssignRep.ts";

/** Eligible lead statuses for AI calling (reuses existing Lead.status enum). */
export const ELIGIBLE_STATUSES = ["New", "Pending"];

/** Calling days order helper. */
const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** Region -> IANA timezone map (Canada). Falls back to settings.default_timezone. */
const REGION_TZ: Record<string, string> = {
  Ontario: "America/Toronto",
  "British Columbia": "America/Vancouver",
  Calgary: "America/Edmonton",
  Edmonton: "America/Edmonton",
  Alberta: "America/Edmonton",
  National: "America/Toronto",
};

export function regionTimezone(region?: string | null, fallback = "America/Toronto"): string {
  if (region && REGION_TZ[region]) return REGION_TZ[region];
  return fallback;
}

/** Parse HH:MM into minutes. Returns null if invalid. */
function parseHM(v?: string | null): number | null {
  if (!v) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h < 0 || h > 23 || mm < 0 || mm > 59) return null;
  return h * 60 + mm;
}

/**
 * Returns true if `nowIso` falls within the configured calling window for the
 * lead's local timezone. Uses Intl with the IANA tz to compute local weekday + minutes.
 */
export function withinCallingHours(settings: any, region?: string | null, nowIso?: string): boolean {
  const tz = regionTimezone(region, settings.default_timezone);
  const now = new Date(nowIso || new Date().toISOString());
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const weekdayShort = parts.find((p) => p.type === "weekday")?.value?.toLowerCase() || "";
  const dayKey = ({ mon: "mon", tue: "tue", wed: "wed", thu: "thu", fri: "fri", sat: "sat", sun: "sun" } as any)[weekdayShort] || weekdayShort.slice(0, 3);
  const allowed: string[] = Array.isArray(settings.calling_days) ? settings.calling_days : ["mon", "tue", "wed", "thu", "fri"];
  if (!allowed.includes(dayKey)) return false;
  const hh = Number(parts.find((p) => p.type === "hour")?.value || "0");
  const mm = Number(parts.find((p) => p.type === "minute")?.value || "0");
  const curMin = hh * 60 + mm;
  const start = parseHM(settings.calling_hours_start) ?? 9 * 60;
  const end = parseHM(settings.calling_hours_end) ?? 20 * 60;
  return curMin >= start && curMin <= end;
}

/** Returns true if the lead is eligible to be enqueued / called. */
export function isLeadEligible(
  lead: any,
  settings: any,
  nowIso?: string,
  opts?: { skipCallingHours?: boolean },
): { eligible: boolean; reason?: string } {
  if (!lead) return { eligible: false, reason: "Lead not found" };
  if (!lead.phone) return { eligible: false, reason: "No phone number" };
  if (lead.ai_do_not_call) return { eligible: false, reason: "Lead marked Do Not Call" };
  if (!ELIGIBLE_STATUSES.includes(lead.status)) return { eligible: false, reason: `Status ${lead.status} not eligible` };
  if (lead.ai_qualified_at) return { eligible: false, reason: "Lead already qualified" };
  // Store allow-list: once an admin has saved a store selection, only leads from
  // the selected stores may be queued or called (empty selection = none).
  if (settings.store_filter_enabled) {
    const allowed: string[] = Array.isArray(settings.allowed_store_numbers) ? settings.allowed_store_numbers : [];
    const store = String(lead.store_number ?? "").trim();
    if (!store || !allowed.includes(store)) return { eligible: false, reason: "Store not enabled for AI calling" };
  }
  // Automatic enqueues skip the calling-hours gate so leads created outside
  // the window are deferred (queued) rather than dropped; the scheduled
  // processor re-checks hours before placing the actual call.
  if (!opts?.skipCallingHours && !withinCallingHours(settings, lead.region, nowIso)) return { eligible: false, reason: "Outside calling hours" };
  return { eligible: true };
}

/** Returns the most-recent AICallingSettings record (or defaults). */
export async function getSettings(base44: any): Promise<any> {
  const rows = await base44.asServiceRole.entities.AICallingSettings.list("-updated_date", 1);
  const s = rows[0] || {};
  return {
    automatic_calling_enabled: s.automatic_calling_enabled ?? false,
    calling_days: s.calling_days?.length ? s.calling_days : ["mon", "tue", "wed", "thu", "fri"],
    calling_hours_start: s.calling_hours_start || "09:00",
    calling_hours_end: s.calling_hours_end || "20:00",
    default_timezone: s.default_timezone || "America/Toronto",
    max_attempts: s.max_attempts ?? 3,
    retry_interval_hours: s.retry_interval_hours ?? 24,
    voicemail_on_attempts: s.voicemail_on_attempts?.length ? s.voicemail_on_attempts : [2],
    live_transfer_enabled: s.live_transfer_enabled ?? false,
    live_transfer_hours_start: s.live_transfer_hours_start || "09:00",
    live_transfer_hours_end: s.live_transfer_hours_end || "17:00",
    qualification_thresholds: s.qualification_thresholds || { hot: 80, qualified: 60, nurture: 40 },
    recording_enabled: s.recording_enabled ?? true,
    auto_book_appointments: s.auto_book_appointments ?? false,
    escalation_contact_emails: s.escalation_contact_emails || [],
    vapi_assistant_id: s.vapi_assistant_id || secrets.get("VAPI_ASSISTANT_ID") || "",
    vapi_phone_number_id: s.vapi_phone_number_id || secrets.get("VAPI_PHONE_NUMBER_ID") || "",
    // Route-aware scheduling (shared by AI Calling + Map + Scheduling Hub).
    consultation_duration_minutes: s.consultation_duration_minutes ?? 60,
    travel_buffer_minutes: s.travel_buffer_minutes ?? 15,
    max_drive_minutes: s.max_drive_minutes ?? 60,
    consultant_working_hours_start: s.consultant_working_hours_start || "08:00",
    consultant_working_hours_end: s.consultant_working_hours_end || "18:00",
    max_appointments_per_day: s.max_appointments_per_day ?? 5,
    geo_optimization_enabled: s.geo_optimization_enabled ?? true,
    geo_weight: typeof s.geo_weight === "number" ? s.geo_weight : 0.5,
    service_territories: Array.isArray(s.service_territories) ? s.service_territories : [],
    store_filter_enabled: s.store_filter_enabled ?? false,
    allowed_store_numbers: Array.isArray(s.allowed_store_numbers) ? s.allowed_store_numbers.map((x: any) => String(x).trim()) : [],
  };
}

/**
 * Resolve or assign a consultant for a lead using the existing autoAssignRep
 * engine. Returns { email, name, reason, previous } without mutating anything;
 * the caller persists the Lead assignment + audit record.
 */
export async function resolveConsultant(base44: any, lead: any): Promise<{
  email: string | null;
  name: string | null;
  reason: string;
  previous: string | null;
  score: number;
}> {
  // Retain an existing eligible consultant.
  if (lead.assigned_to_email) {
    return {
      email: lead.assigned_to_email,
      name: lead.assigned_to_name || "",
      reason: "existing_assignment",
      previous: null,
      score: 0,
    };
  }
  const result = await autoAssignRep(base44, {
    lead_type: lead.lead_type,
    renovation_type: lead.renovation_type,
    project_type: lead.project_type,
    store_number: lead.store_number,
    store_name: lead.store_name,
    region: lead.region,
  });
  return {
    email: result.rep_email,
    name: result.rep_name,
    reason: result.matched_rule === "none" ? "none" : result.matched_rule,
    previous: null,
    score: 0,
  };
}

/** Normalize a phone number to E.164 (best-effort, North America default). */
export function normalizePhone(raw?: string | null): string | null {
  if (!raw) return null;
  let d = String(raw).replace(/[^\d+]/g, "");
  if (!d) return null;
  if (d.startsWith("+")) return d;
  if (d.length === 10) return "+1" + d;
  if (d.length === 11 && d.startsWith("1")) return "+" + d;
  return "+" + d;
}

/** Split a full name into first/last (best-effort). */
export function splitName(full?: string | null): { first: string; last: string } {
  if (!full) return { first: "", last: "" };
  const parts = full.trim().split(/\s+/);
  return { first: parts[0] || "", last: parts.slice(1).join(" ") };
}

/** Build the Vapi call payload (variable values sent dynamically per call). */
/** Fetch a Vapi assistant's config (GET /assistant/{id}). Best-effort; callers
 *  fall back gracefully on failure so a fetch error never blocks a call. */
async function fetchVapiAssistant(assistantId: string): Promise<any> {
  const apiKey = secrets.get("VAPI_API_KEY");
  if (!apiKey || !assistantId) throw new Error("missing VAPI_API_KEY or assistantId");
  const res = await fetch(`https://api.vapi.ai/assistant/${encodeURIComponent(assistantId)}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Vapi assistant fetch failed (${res.status}): ${text}`);
  return JSON.parse(text);
}

export async function buildVapiCallPayload(opts: {
  lead: any;
  consultant: any;
  assistantId: string;
  phoneNumberId: string;
  customerVars: Record<string, string>;
}): Promise<any> {
  const { lead, consultant, assistantId, phoneNumberId, customerVars } = opts;
  const { first, last } = splitName(lead.customer_name);
  // Service the lead actually expressed interest in (prefer the customer-facing
  // Service Name / project_type over the internal renovation_type category).
  const serviceLabel = lead.project_type || lead.renovation_type || "";
  // Credible reason for the call: Home Depot leads name the referral source;
  // private leads keep it generic so we never expose the wrong origin.
  const inquiryReason = lead.is_private
    ? "your recent renovation inquiry"
    : "the renovation inquiry you submitted through Home Depot";
  // Opening greeting: warm confirm + credible context + soft consent question.
  // "virtual assistant" is intentionally omitted — naming the assistant as a bot
  // in the opener measurably raises hang-ups; the system prompt already frames
  // Alex's persona for the rest of the call.
  const firstMessage = `Hi ${first || "there"}, this is Alex with TriCoast Renovations${serviceLabel ? `, following up about your ${serviceLabel} project` : ""}. I'm calling about ${inquiryReason}. Is now a good time to talk for just a couple of minutes?`;
  // Embed the webhook server URL + secret on every call so Vapi posts
  // end-of-call events back to our webhook regardless of dashboard defaults.
  // Without this, calls stay "ringing" forever because no completion event
  // ever reaches receiveVapiCallWebhook.
  // Always use the canonical published app domain for webhook delivery: the
  // webhook function is guaranteed served there, and a misconfigured or
  // unreachable custom domain (which APP_BASE_URL may point at) would silently
  // break all call-completion events. APP_BASE_URL is intentionally ignored
  // for the webhook target.
  const baseUrl = "https://tricoast-os.base44.app";
  const webhookSecret = secrets.get("VAPI_WEBHOOK_SECRET") || "";
  // Vapi's /call endpoint rejects a top-level `serverSecret`, so the secret
  // travels in the webhook URL as a query param — verifyVapiWebhook checks it.
  const webhookUrl = baseUrl
    ? `${baseUrl}/functions/receiveVapiCallWebhook${webhookSecret ? `?secret=${encodeURIComponent(webhookSecret)}` : ''}`
    : '';
  // --- Assistant prompt extension ---
  // The TriCoast assistant's system prompt lives in the Vapi dashboard. We
  // extend it per-call with a persistent business-policy reminder and, when
  // present, the sales-team lead notes. This is non-destructive: we spread the
  // original model config (provider, model, temperature, knowledge base, tools…)
  // and only append system messages, so the persona + qualification flow are
  // preserved.
  const POLICY_BLOCK =
    "BUSINESS POLICY (must follow): TriCoast Renovations does NOT quote or take on single line-item / one-off jobs — for example installing a single toilet, replacing one vanity, installing a single light fixture, tiling a small patch, or any other single small task. TriCoast only books full renovation projects (e.g. full bathroom, full kitchen, full basement, tub-to-shower conversion, full tile install). " +
    "If the caller asks for a single line item or single small task, politely but clearly explain that TriCoast does not offer single-item work and only takes on full renovation projects. Do NOT offer to quote, schedule, or book a site visit for a single line item. If they are interested in a full renovation, offer to have a consultant follow up. Keep the response brief and natural.";
  const leadNotes = (lead.notes || "").toString().trim();
  const notesBlock = leadNotes
    ? `LEAD CONTEXT (internal sales-team notes — do NOT read these verbatim; weave relevant details naturally into the conversation):\n` +
      `- Notes: ${leadNotes.slice(0, 1500)}\n\n` +
      `If the notes mention specific project details, timeline preferences, budget concerns, site-access instructions (buzz code, lockbox, parking, concierge), or a secondary contact, acknowledge or confirm that information with the customer during the call when relevant. Do not mention that you are reading from notes.`
    : "";
  const consultantName = (consultant?.name || "").toString().trim();
  const consultantBlock = consultantName
    ? `ASSIGNED CONSULTANT (must follow): When you offer or confirm a site visit / consultation, tell the customer that ${consultantName}, their assigned TriCoast consultant, will be the one coming out to do the site visit (e.g. "${consultantName}, your assigned consultant, will be visiting you"). Say the name and role once when offering times and again when confirming the booking. Do not invent any other name.`
    : "";
  const blocks = [POLICY_BLOCK, consultantBlock, notesBlock].filter(Boolean);
  let modelOverride: Record<string, any> | undefined;
  if (blocks.length) {
    try {
      const assistant = await fetchVapiAssistant(assistantId);
      const origModel = (assistant?.model || {}) as Record<string, any>;
      const extraMessages = blocks.map((content) => ({ role: "system", content }));
      if (Array.isArray(origModel.messages) && origModel.messages.length) {
        modelOverride = { ...origModel, messages: [...origModel.messages, ...extraMessages] };
      } else if (typeof origModel.systemPrompt === "string" && origModel.systemPrompt) {
        modelOverride = { ...origModel, systemPrompt: `${origModel.systemPrompt}\n\n${blocks.join("\n\n")}` };
      } else {
        modelOverride = { ...origModel, messages: extraMessages };
      }
    } catch {
      // Fetch failed — fall back to no injection so the call still goes out.
    }
  }

  return {
    assistantId,
    phoneNumberId,
    customer: {
      number: normalizePhone(lead.phone),
      name: lead.customer_name || undefined,
    },
    metadata: {
      lead_id: lead.id,
      queue_id: customerVars.queue_id || "",
    },
    assistantOverrides: {
      // serverUrl is an assistant-level field; override it per-call here so
      // Vapi posts end-of-call events to our webhook. The /call root rejects
      // a top-level serverUrl ("property serverUrl should not exist").
      ...(webhookUrl ? { serverUrl: webhookUrl } : {}),
      firstMessage,
      // Hang up after 10s of silence (Vapi's default is 30s).
      silenceTimeoutSeconds: 10,
      // Only interrupt the AI once the caller says a real word, so throat-clears
      // and other non-speech sounds don't cut it off (default numWords 0 = any voice).
      stopSpeakingPlan: { numWords: 1, voiceSeconds: 0.3, backoffSeconds: 1 },
      ...(modelOverride ? { model: modelOverride } : {}),
      variableValues: {
        customer_first_name: first,
        customer_last_name: last,
        customer_full_name: lead.customer_name || "",
        customer_phone: lead.phone || "",
        customer_email: lead.email || "",
        // Service Name (lead.project_type, e.g. "Bathroom Renovation") is the
        // customer-facing service label shown in the lead details UI; prefer it
        // over the renovation_type category enum so the AI references the
        // service name, not the internal reno category.
        lead_type: lead.project_type || lead.renovation_type || "",
        store_number: lead.store_number || "",
        store_name: lead.store_name || "",
        region: lead.region || "",
        address: lead.address || lead.postal_code || "",
        lead_source: lead.source || "",
        customer_notes: lead.notes || "",
        assigned_consultant_name: consultant?.name || "",
        consultant_phone: consultant?.phone || "",
        consultant_email: consultant?.email || "",
        consultant_availability: consultant?.availability || "business hours",
        existing_appointment: lead.site_visit_date || "",
        // Variables the assistant's system prompt + firstMessage templates
        // reference by name ({{renovation}}, {{store}}, {{firstName}}, …).
        // These MUST match the prompt's variable names or they render empty —
        // e.g. without `store` the check_availability/bookAppointment tools
        // (which require store) fail. lead_type→renovation maps our field to
        // the prompt's expected variable so the AI already knows the reno type.
        renovation: lead.project_type || lead.renovation_type || "",
        serviceType: lead.project_type || lead.renovation_type || "",
        project_type: lead.project_type || lead.renovation_type || "",
        firstName: first,
        name: lead.customer_name || "",
        store: lead.store_number || "",
        email: lead.email || "",
        notes: lead.notes || "",
        location: [lead.city, lead.region].filter(Boolean).join(", "),
        ...customerVars,
      },
    },
  };
}

/** Call Vapi POST /call. Returns { callId } or throws. */
export async function createVapiCall(payload: any): Promise<{ callId: string; raw?: any }> {
  const apiKey = secrets.get("VAPI_API_KEY");
  if (!apiKey) throw new Error("VAPI_API_KEY secret is not set");
  const res = await fetch("https://api.vapi.ai/call", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  let data: any;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!res.ok) throw new Error(`Vapi call failed (${res.status}): ${text}`);
  return { callId: data.id || data.callId || data.call_id || "", raw: data };
}

/**
 * Extract the Vapi call object, tool-call id, and parsed tool arguments from a
 * Vapi custom-tool webhook body. Vapi has two payload shapes:
 *   - v3 (ServerMessageToolCalls): { type, call, toolCallList: [{id, function:{arguments}}] }
 *   - legacy: { message: { type, call, toolCalls: [{id, function:{arguments}}] } }
 * The current assistant sends the v3 shape, so `body.toolCallList` is the
 * authoritative source for the tool-call id + arguments. Reading the legacy
 * `body.message.toolCalls` path yields an empty toolCallId, which Vapi can't
 * match to the in-flight tool call — the assistant then tells the customer it
 * "can't access scheduling".
 */
export function extractVapiToolCall(body: any): {
  call: any;
  toolCallId: string;
  args: Record<string, any>;
} {
  const call = body?.call || body?.message?.call || body?.data?.call || {};
  const tc = body?.toolCallList?.[0] || body?.message?.toolCalls?.[0] || {};
  const toolCallId = tc.id || body?.message?.toolCallId || body?.toolCallId || '';
  const rawArgs = tc?.function?.arguments;
  let args: Record<string, any> = {};
  if (typeof rawArgs === 'string') {
    try { args = JSON.parse(rawArgs) || {}; } catch { /* leave empty */ }
  } else if (rawArgs && typeof rawArgs === 'object') {
    args = rawArgs as Record<string, any>;
  }
  return { call, toolCallId, args };
}

/** Verify the inbound Vapi webhook shared secret. */
export function verifyVapiWebhook(req: Request): boolean {
  const secret = secrets.get("VAPI_WEBHOOK_SECRET");
  if (!secret) return false;
  // Vapi sends the secret as a header `x-vapi-secret` or a `secret` query param.
  const headerSecret = req.headers.get("x-vapi-secret") || req.headers.get("x-vapi-webhook-secret");
  if (headerSecret && headerSecret === secret) return true;
  try {
    const url = new URL(req.url);
    const qp = url.searchParams.get("secret");
    if (qp && qp === secret) return true;
  } catch { /* ignore */ }
  return false;
}

/**
 * Compute a 0-100 qualification score from structured answers + lead context.
 * Weighted across: service-area match, project-type match, ownership, timeline,
 * budget, readiness, contact completeness, service offered, interest level.
 * Returns { score, explanation }.
 */
export function computeQualificationScore(opts: {
  answers: Record<string, string>;
  lead: any;
  settings: any;
}): { score: number; explanation: string } {
  const { answers, lead } = opts;
  const a = answers || {};
  const factors: { label: string; pts: number; max: number }[] = [];

  // Service-area match: region present and supported (we treat any known region as match).
  const areaMatch = !!lead.region;
  factors.push({ label: `Service-area match: ${areaMatch ? "region on file" : "unknown region"}`, pts: areaMatch ? 12 : 0, max: 12 });

  // Project-type match: renovation_type present.
  const typeMatch = !!lead.renovation_type;
  factors.push({ label: `Project-type match: ${typeMatch ? lead.renovation_type : "not specified"}`, pts: typeMatch ? 12 : 0, max: 12 });

  // Ownership / authority.
  const own = (a.ownership || a.authority || "").toLowerCase();
  const ownOk = own.includes("own") || own.includes("owner") || own.includes("authorize") || own.includes("yes");
  factors.push({ label: `Ownership/authority: ${ownOk ? "confirmed" : "unclear"}`, pts: ownOk ? 14 : 4, max: 14 });

  // Timeline.
  const timeline = (a.timeline || "").toLowerCase();
  let tlPts = 4;
  if (timeline.includes("asap") || timeline.includes("soon") || timeline.includes("immediate")) tlPts = 12;
  else if (timeline.includes("month") || timeline.includes("weeks")) tlPts = 10;
  else if (timeline.includes("plan") || timeline.includes("thinking")) tlPts = 6;
  factors.push({ label: `Timeline readiness: ${timeline || "unknown"}`, pts: tlPts, max: 12 });

  // Budget.
  const budget = (a.budget || "").toLowerCase();
  let bdPts = 4;
  const bdNum = (a.budget || "").replace(/[^\d]/g, "");
  if (bdNum && Number(bdNum) >= 5000) bdPts = 12;
  else if (budget.includes("range") || budget.includes("approved") || budget.includes("finance")) bdPts = 10;
  factors.push({ label: `Budget suitability: ${a.budget || "unknown"}`, pts: bdPts, max: 12 });

  // Readiness to schedule.
  const sched = (a.availability || a.best_time || "").toLowerCase();
  const schedOk = sched.length > 0 && !sched.includes("not sure") && !sched.includes("later");
  factors.push({ label: `Readiness to schedule: ${schedOk ? "provided times" : "not yet"}`, pts: schedOk ? 12 : 5, max: 12 });

  // Contact-info completeness.
  let contactPts = 0;
  if (lead.phone) contactPts += 4;
  if (lead.email) contactPts += 4;
  if (lead.address || lead.postal_code) contactPts += 4;
  factors.push({ label: `Contact completeness: ${contactPts}/12`, pts: contactPts, max: 12 });

  // Service offered (renovation type maps to an offered service).
  const offered = !!lead.renovation_type;
  factors.push({ label: `Service offered: ${offered ? "yes" : "unknown"}`, pts: offered ? 8 : 0, max: 8 });

  // Interest level (sentiment-driven).
  const interest = (a.interest_level || "").toLowerCase();
  let intPts = 3;
  if (interest.includes("high") || interest.includes("excited") || interest.includes("ready")) intPts = 6;
  else if (interest.includes("medium") || interest.includes("maybe")) intPts = 4;
  factors.push({ label: `Interest level: ${interest || "neutral"}`, pts: intPts, max: 6 });

  let score = 0;
  for (const f of factors) score += f.pts;
  score = Math.max(0, Math.min(100, Math.round(score)));
  const explanation = factors.map((f) => `• ${f.label} (+${f.pts}/${f.max})`).join("\n");
  return { score, explanation };
}

/** Map a numeric score to an outcome category using settings thresholds. */
export function outcomeFromScore(score: number, settings: any): string {
  const t = settings.qualification_thresholds || { hot: 80, qualified: 60, nurture: 40 };
  if (score >= t.hot) return "Hot Lead";
  if (score >= t.qualified) return "Qualified";
  if (score >= t.nurture) return "Nurture";
  return "Not Qualified";
}

/** Next attempt time respecting retry spacing (no same-day unless requested). */
export function nextAttemptTime(settings: any, nowIso?: string): string {
  const now = new Date(nowIso || new Date().toISOString());
  const hours = Number(settings.retry_interval_hours) || 24;
  now.setHours(now.getHours() + hours);
  return now.toISOString();
}

/** Detect opt-out phrases in a transcript or message. */
const OPT_OUT_PHRASES = ["stop calling", "do not call", "remove me", "don't call", "take me off", "opt out", "stop contacting"];
export function detectOptOut(text?: string | null): boolean {
  if (!text) return false;
  const t = text.toLowerCase();
  return OPT_OUT_PHRASES.some((p) => t.includes(p));
}

/**
 * Voicemail / answering-machine / no-answer detection.
 *
 * Vapi usually sets call.status to "voicemail" or "no-answer" and provides an
 * endedReason, but some calls that reach an answering machine are reported as
 * "ended" (the assistant connected, spoke into the greeting, then the call
 * dropped). This classifier combines the provider status, endedReason, and
 * transcript cues to reclassify those cases — but only when there is NO
 * genuine live user response, so a real person is never misclassified as a
 * machine based on an uncertain cue.
 */
const VOICEMAIL_CUES = [
  "leave a message", "leave your message", "leave a brief", "leave me a",
  "at the tone", "after the tone", "after the beep", "at the sound of the tone",
  "please leave", "record your", "recorded message", "mailbox is full",
  "not able to take your call", "unable to take your call", "i'm not available",
  "not available to take", "you have reached", "you've reached",
  "is not available", "are not available", "if you'd like to leave",
  "if you would like to leave", "hang up and try", "leave a message after",
];
const ANSWERING_MACHINE_CUES = [
  "press 1", "press 2", "for sales press", "for service press", "for billing press",
  "if you know your party", "dial the extension", "stay on the line",
  "your call is important", "you may record",
];

/** Extract the callee-side text from a normalized transcript (drop assistant lines). */
function extractUserSideTranscript(transcript: string): string {
  if (!transcript) return "";
  const lines = transcript.split("\n");
  const userLines: string[] = [];
  for (const line of lines) {
    const m = /^([^:]+):\s*(.*)$/.exec(line);
    if (!m) { userLines.push(line); continue; }
    const role = m[1].toLowerCase().trim();
    const text = m[2];
    if (["assistant", "ai", "bot", "alex", "system"].includes(role)) continue;
    userLines.push(text);
  }
  return userLines.join(" ");
}

/** True when the transcript shows a genuine live user reply (not a machine greeting). */
function hasLiveUserDialogue(transcript: string): boolean {
  const userText = extractUserSideTranscript(transcript).toLowerCase().trim();
  if (!userText) return false;
  const words = userText.split(/\s+/).filter(Boolean);
  if (words.length < 3) return false;
  // Strip machine cues; if meaningful content remains, treat as live.
  let stripped = userText;
  for (const p of [...VOICEMAIL_CUES, ...ANSWERING_MACHINE_CUES]) {
    stripped = stripped.split(p).join(" ");
  }
  return stripped.split(/\s+/).filter(Boolean).length >= 3;
}

export function detectVoicemailOrNoAnswer(opts: {
  vapiStatus?: string;
  callStatus?: string;
  transcript?: string;
  durationSeconds?: number;
  endedReason?: string;
}): { kind: "voicemail" | "no_answer" | "none"; confidence: "high" | "low"; reason: string } {
  const vapiStatus = (opts.vapiStatus || "").toLowerCase();
  const endedReason = (opts.endedReason || "").toLowerCase();
  const transcript = opts.transcript || "";
  const duration = Number(opts.durationSeconds) || 0;
  const userText = extractUserSideTranscript(transcript).toLowerCase();
  const fullText = transcript.toLowerCase();

  // 1) Explicit provider signals.
  if (vapiStatus === "voicemail" || endedReason === "voicemail") {
    return { kind: "voicemail", confidence: "high", reason: "provider:voicemail" };
  }
  if (
    vapiStatus === "no-answer" ||
    endedReason === "customer-did-not-answer" ||
    endedReason === "no-answer"
  ) {
    return { kind: "no_answer", confidence: "high", reason: "provider:no-answer" };
  }

  // 2) Transcript cues — only when no genuine live user dialogue.
  if (!hasLiveUserDialogue(transcript)) {
    if (VOICEMAIL_CUES.some((p) => userText.includes(p) || fullText.includes(p))) {
      return { kind: "voicemail", confidence: "high", reason: "transcript:voicemail-greeting" };
    }
    if (ANSWERING_MACHINE_CUES.some((p) => userText.includes(p))) {
      return { kind: "voicemail", confidence: "high", reason: "transcript:answering-machine" };
    }
    // No callee speech at all + short duration → no answer.
    if (!userText && duration > 0 && duration < 30) {
      return { kind: "no_answer", confidence: "high", reason: "no-user-speech:short-duration" };
    }
  }

  return { kind: "none", confidence: "low", reason: "" };
}

/** Human-readable label for a voicemail / no-answer detection, for UI display. */
export function detectionLabel(d: { kind: string; reason: string }): string {
  if (d.kind === "voicemail") {
    if (d.reason === "provider:voicemail") return "Voicemail detected by provider";
    if (d.reason === "transcript:voicemail-greeting") return "Voicemail greeting detected";
    if (d.reason === "transcript:answering-machine") return "Answering machine / IVR detected";
    return "Voicemail detected";
  }
  if (d.kind === "no_answer") {
    if (d.reason === "provider:no-answer") return "No answer (provider)";
    if (d.reason === "no-user-speech:short-duration") return "No answer — no response within call";
    return "No answer";
  }
  return "";
}

/**
 * Collect the assigned consultant's existing OS-calendar commitments — the same
 * records the Master Calendar renders — so AI appointment booking can avoid
 * double-booking the rep. Returns a Set of YYYY-MM-DD dates the consultant is
 * already committed (site visits they own, job starts, trade starts, follow-ups).
 */
export async function consultantBookedDates(base44: any, consultantEmail?: string | null): Promise<Set<string>> {
  const booked = new Set<string>();
  if (!consultantEmail) return booked;
  const email = String(consultantEmail).toLowerCase();

  // Site visits on leads assigned to this rep.
  const leads = await base44.asServiceRole.entities.Lead.filter({ assigned_to_email: consultantEmail }, "-created_date", 500);
  for (const l of leads) {
    if (l.site_visit_date) booked.add(String(l.site_visit_date).slice(0, 10));
  }
  // Index this rep's lead ids so we can match follow-up activities without an N+1 lookup.
  const repLeadIds = new Set(leads.map((l: any) => l.id));

  // Job starts + trade starts on quotes owned by this rep.
  const quotes = await base44.asServiceRole.entities.Quote.filter({ sales_rep_email: consultantEmail }, "-created_date", 500);
  for (const q of quotes) {
    if (q.job_start_date) booked.add(String(q.job_start_date).slice(0, 10));
    if (q.trade_start_dates && typeof q.trade_start_dates === "object") {
      for (const v of Object.values(q.trade_start_dates)) {
        const dt = typeof v === "object" ? (v as any)?.date : v;
        if (dt) booked.add(String(dt).slice(0, 10));
      }
    }
  }

  // Follow-up activities on this rep's leads (cross-reference the rep's lead ids).
  try {
    const acts = await base44.asServiceRole.entities.LeadActivity.filter({ type: "follow_up" }, "follow_up_date", 500);
    for (const a of acts) {
      if (a.lead_id && repLeadIds.has(a.lead_id) && a.follow_up_date) {
        booked.add(String(a.follow_up_date).slice(0, 10));
      }
    }
  } catch { /* LeadActivity lookup best-effort */ }
  return booked;
}

/**
 * Find the next available site-visit date for the consultant starting from
 * `preferredDate` (YYYY-MM-DD). Skips weekends and any date already committed
 * on the OS calendar for this rep. Respects the configured calling-days window.
 * Returns the first free YYYY-MM-DD (may be the preferred date itself if free).
 */
export async function findNextAvailableSlot(
  base44: any,
  consultantEmail: string | null,
  preferredDate: string,
  settings: any,
): Promise<{ date: string; shifted: boolean }> {
  const booked = await consultantBookedDates(base44, consultantEmail);
  const allowedDays: string[] = Array.isArray(settings.calling_days) ? settings.calling_days : ["mon", "tue", "wed", "thu", "fri"];
  const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

  const cursor = new Date(preferredDate + "T00:00:00");
  let shifted = false;
  for (let i = 0; i < 60; i++) {
    const ds = cursor.toISOString().slice(0, 10);
    const dayKey = DAY_KEYS[cursor.getDay()];
    const isWeekend = cursor.getDay() === 0 || cursor.getDay() === 6;
    if (!isWeekend && allowedDays.includes(dayKey) && !booked.has(ds)) {
      return { date: ds, shifted };
    }
    cursor.setDate(cursor.getDate() + 1);
    shifted = true;
  }
  // Fallback: return the preferred date if nothing free found in 60 days.
  return { date: preferredDate, shifted: false };
}