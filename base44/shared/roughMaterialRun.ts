/**
 * Shared driver for one Rough Materials Advisor generation run.
 *
 * The advisor is a conversational agent: it decides when its own turn ends, and on a
 * large job a turn can end before `saveRoughMaterials` has been called. That used to
 * leave a half-generated list sitting there until somebody typed "continue".
 *
 * This module owns the run from the outside. Each short, idempotent call looks at the
 * run's conversation and, when the advisor's turn has ended before the list was saved,
 * automatically re-enters the workflow with a continuation prompt that resumes from the
 * last completed batch without repeating rows already produced. A run is only ever marked
 * completed when a saved RoughMaterialList for that quote actually exists — the list
 * itself is still written in one shot by saveRoughMaterials, exactly as before, so nothing
 * about how materials are calculated, priced or validated changes here.
 *
 * The decision functions are pure so the completion behaviour can be regression tested
 * without a live agent.
 */

import { retryWithBackoff } from "./retryWithBackoff.ts";

export const RUN_LIMITS = {
  /** Automatic continuations allowed per run before it is reported as failed. */
  maxContinuations: 6,
  /** How long the advisor may be silent before its turn is treated as ended. */
  stallQuietMs: 90_000,
  /**
   * Time budget for a single run. Past this the run is wrapped up: the advisor is told to
   * validate and save the rows it has already produced, so a large job that is still moving
   * keeps its work instead of being discarded at an arbitrary point.
   */
  maxRunMs: 60 * 60_000,
  /** Absolute ceiling — a run is stopped here whatever it is doing. */
  hardRunMs: 120 * 60_000,
  /**
   * After this long without the conversation moving, an "answering" flag left behind by a
   * hung turn is ignored and the run is continued instead of waiting on it forever.
   */
  stallAbsoluteMs: 3 * 60_000,
  /** A list saved within this window of the run start still counts as this run's. */
  completionGraceMs: 10_000,
  /** Two ticks may not resume the same run closer together than this. */
  nudgeCooldownMs: 60_000,
};

const IN_FLIGHT_STATUSES = ["pending", "running", "in_progress"];
/** After this long without the conversation moving, a stuck "answering" flag is ignored. */
const ABSOLUTE_STALL_MS = RUN_LIMITS.stallAbsoluteMs;

export type AgentToolCall = { name?: string; status?: string };
export type AgentMessage = {
  role?: string;
  content?: string;
  created_date?: string;
  tool_calls?: AgentToolCall[];
};
export type RunVerdict = {
  state: "completed" | "waiting" | "stalled" | "exhausted" | "timed_out";
  shouldNudge: boolean;
  reason: string;
  elapsedMs: number;
  quietMs: number;
  continuations: number;
  tools_completed: number;
  price_lookups: number;
  in_flight: boolean;
  last_activity_at: string;
};

export const STAGE_PLAN: Record<string, { label: string; pct: number }> = {
  starting: { label: "Starting the advisor", pct: 5 },
  reading_scope: { label: "Reading the scope of work", pct: 15 },
  reading_photos: { label: "Interpreting photos and drawings", pct: 40 },
  pricing: { label: "Pricing SKUs on homedepot.ca", pct: 55 },
  validating: { label: "Running the pre-save rules check", pct: 85 },
  saving: { label: "Saving the completed list", pct: 95 },
  completed: { label: "Complete", pct: 100 },
};

export function parseMs(value: unknown): number {
  const raw = String(value || "").trim();
  if (!raw) return 0;
  // Platform timestamps arrive without a zone and with microseconds, e.g.
  // "2026-10-21T13:29:52.350000" — normalise before parsing or the offset is wrong.
  const normalized = raw.replace(/(\.\d{3})\d+/, "$1");
  const withZone = /(z|[+-]\d{2}:?\d{2})$/i.test(normalized) ? normalized : `${normalized}Z`;
  const t = Date.parse(withZone);
  return Number.isFinite(t) ? t : 0;
}

/** Most recent sign of life in the conversation, falling back to the run start. */
export function lastActivityMs(messages: AgentMessage[] = [], fallbackMs = 0): number {
  let last = 0;
  for (const m of messages || []) last = Math.max(last, parseMs(m?.created_date));
  return last || fallbackMs;
}

export function toolStats(messages: AgentMessage[] = []) {
  let toolsCompleted = 0;
  let inFlight = false;
  let priceLookups = 0;
  const seen = new Set<string>();
  for (const m of messages || []) {
    for (const tc of m?.tool_calls || []) {
      const name = String(tc?.name || "");
      const status = String(tc?.status || "").toLowerCase();
      if (IN_FLIGHT_STATUSES.includes(status)) inFlight = true;
      else toolsCompleted++;
      if (name) seen.add(name);
      if (name === "lookupHomeDepotUnitPrice") priceLookups++;
    }
  }
  return { toolsCompleted, inFlight, priceLookups, seen };
}

/** True while a tool call is still running — the run must never be nudged then. */
export function hasInFlightTool(messages: AgentMessage[] = []): boolean {
  return toolStats(messages).inFlight;
}

/**
 * Pipeline progress for the UI. `previousPct` keeps the bar monotonic, so a run never
 * appears to go backwards between two reads.
 */
export function deriveProgress({ messages = [], previousPct = 0 }: { messages?: AgentMessage[]; previousPct?: number } = {}) {
  const stats = toolStats(messages);
  const seen = stats.seen;

  let stage = "starting";
  if (seen.size > 0) stage = "reading_scope";
  if (seen.has("interpretQuoteAttachments")) stage = "reading_photos";
  if (stats.priceLookups > 0) stage = "pricing";
  if (seen.has("validateRoughMaterials")) stage = "validating";
  if (seen.has("saveRoughMaterials")) stage = "saving";

  let pct = STAGE_PLAN[stage]?.pct ?? 5;
  if (stats.priceLookups > 0) {
    // Pricing dominates the middle of a run: every finished SKU lookup moves the bar.
    const pricingPct = 55 + Math.min(28, stats.priceLookups * 2);
    pct = Math.max(pct, pricingPct);
  }

  return {
    stage,
    stage_label: STAGE_PLAN[stage]?.label ?? STAGE_PLAN.starting.label,
    progress_pct: Math.max(previousPct || 0, Math.min(95, Math.round(pct))),
    tools_completed: stats.toolsCompleted,
    price_lookups: stats.priceLookups,
    in_flight: stats.inFlight,
  };
}

/**
 * The newest list saved at/after the run started. Lists from earlier runs are ignored, so
 * a re-generation can never be declared complete by its predecessor.
 */
export function completedListForRun<T extends { created_date?: string }>(
  lists: T[] = [],
  startedMs = 0,
  graceMs = RUN_LIMITS.completionGraceMs,
): T | null {
  const cutoff = startedMs - graceMs;
  const fresh = (lists || [])
    .filter((l) => parseMs(l?.created_date) >= cutoff)
    .sort((a, b) => parseMs(b?.created_date) - parseMs(a?.created_date));
  return fresh[0] || null;
}

/** Decide what the run needs right now: nothing, a continuation, completion or failure. */
export function evaluateRun({
  messages = [],
  nowMs = Date.now(),
  startedMs = 0,
  savedList = null,
  continuations = 0,
  stallQuietMs = RUN_LIMITS.stallQuietMs,
  answering = false,
  conversationUpdatedAt = "",
}: {
  messages?: AgentMessage[];
  nowMs?: number;
  startedMs?: number;
  savedList?: unknown;
  continuations?: number;
  stallQuietMs?: number;
  answering?: boolean;
  conversationUpdatedAt?: string;
} = {}): RunVerdict {
  const elapsedMs = Math.max(0, nowMs - startedMs);
  // The conversation record is the run's heartbeat: agent messages carry no timestamps.
  const lastActivity = Math.max(lastActivityMs(messages, startedMs), parseMs(conversationUpdatedAt));
  const quietMs = Math.max(0, nowMs - lastActivity);
  const stats = toolStats(messages);
  const agentSpoke = (messages || []).some((m) => m?.role === "assistant");
  // "answering" means the agent is mid-turn. It only holds off a continuation for so long, so a
  // flag left behind by an interrupted turn cannot strand the run forever.
  const answeringHolds = !!answering && quietMs < ABSOLUTE_STALL_MS;
  const inFlight = stats.inFlight || answeringHolds;

  const base = {
    elapsedMs,
    quietMs,
    continuations,
    tools_completed: stats.toolsCompleted,
    price_lookups: stats.priceLookups,
    in_flight: inFlight,
    last_activity_at: lastActivity ? new Date(lastActivity).toISOString() : "",
  };

  if (savedList) return { ...base, state: "completed", shouldNudge: false, reason: "list_saved" };
  // Absolute safety net, applied whatever the advisor is doing.
  if (elapsedMs > RUN_LIMITS.hardRunMs) return { ...base, state: "timed_out", shouldNudge: false, reason: "run_time_exceeded" };
  if (inFlight) return { ...base, state: "waiting", shouldNudge: false, reason: "tool_in_flight" };
  if (quietMs < stallQuietMs) {
    return { ...base, state: "waiting", shouldNudge: false, reason: agentSpoke ? "turn_in_progress" : "starting" };
  }
  if (continuations >= RUN_LIMITS.maxContinuations) {
    return { ...base, state: "exhausted", shouldNudge: false, reason: "continuation_limit_reached" };
  }
  // Out of time budget, but the list is not saved: ask for a wrap-up save rather than throw the
  // run's work away. It still counts against the continuation budget, so it cannot loop forever.
  if (elapsedMs > RUN_LIMITS.maxRunMs) {
    return { ...base, state: "stalled", shouldNudge: true, reason: "wrap_up" };
  }
  return {
    ...base,
    state: "stalled",
    shouldNudge: true,
    reason: agentSpoke ? "turn_ended_before_save" : "no_agent_activity",
  };
}

/**
 * The message that opens a run — the same request the advisor was always given,
 * followed by the job's AFS change orders when it has any, so the list covers the
 * job as it now stands rather than the original scope alone.
 */
export function kickoffPrompt(
  quoteNumber = "",
  renovationType = "",
  afsScope = "",
  instructionBlock = "",
): string {
  const base = `Generate rough materials for quote ${quoteNumber}, renovation type: ${renovationType || "N/A"}`;
  const withAfs = afsScope ? `${base}\n\n${afsScope}` : base;
  // The PM's confirmed standing instructions travel with the kickoff, so a run
  // starts from the rule set even before the advisor queries the entity.
  return instructionBlock ? `${withAfs}\n\n${instructionBlock}` : withAfs;
}

/** The message that resumes a run whose turn ended early, without repeating rows. */
export function continuationPrompt({
  quoteNumber = "",
  attempt = 1,
  maxAttempts = RUN_LIMITS.maxContinuations,
}: { quoteNumber?: string; attempt?: number; maxAttempts?: number } = {}): string {
  return [
    `Automatic continuation ${attempt} of ${maxAttempts} for quote ${quoteNumber}.`,
    "Your previous turn ended before saveRoughMaterials was called, so this run is NOT complete.",
    "Resume the workflow now, in this same response, from exactly where you stopped:",
    "- Keep every material row you have already calculated. Do NOT repeat, re-list or re-price an item you already produced — repeating a row duplicates the purchase order.",
    "- Work through the remaining batches of the job (room by room, trade by trade) and keep going between batches without pausing.",
    "- Call lookupHomeDepotUnitPrice only for SKUs you have not priced yet in this run.",
    "- Finish with validateRoughMaterials, then call saveRoughMaterials exactly once with the FULL list (the rows you already produced plus the new rows).",
    "- Do not ask for confirmation, do not summarise a plan, and do not end your response until saveRoughMaterials has returned.",
  ].join("\n");
}

/** The message that closes a run out once its time budget is spent — save, don't restart. */
export function wrapUpPrompt({
  quoteNumber = "",
  attempt = 1,
  maxAttempts = RUN_LIMITS.maxContinuations,
}: { quoteNumber?: string; attempt?: number; maxAttempts?: number } = {}): string {
  return [
    `Automatic continuation ${attempt} of ${maxAttempts} for quote ${quoteNumber} — the run is out of time, so finish it now.`,
    "Do NOT start any new batch of work. Everything you have already produced still counts, and the run is discarded if it does not save.",
    "- Keep every material row you have already produced. Do NOT repeat, re-list or re-price an item you already produced — repeating a row duplicates the purchase order.",
    "- Skip the remaining price lookups: use the prices you already have, and mark any row you could not price as needing review.",
    "- Call validateRoughMaterials, then call saveRoughMaterials exactly once with the FULL list of every row you have produced.",
    "- Do not ask for confirmation, do not summarise a plan and do not end your response before saveRoughMaterials has returned.",
  ].join("\n");
}

/** Rough materials saved for this run's quote, or null. */
export async function findRunSavedList(base44: any, run: any) {
  const query = run?.quote_id ? { quote_id: run.quote_id } : { quote_number: run?.quote_number };
  if (!query.quote_id && !query.quote_number) return null;
  const lists = await retryWithBackoff(() => base44.asServiceRole.entities.RoughMaterialList.filter(query), { maxRetries: 2 });
  return completedListForRun(lists || [], parseMs(run?.started_at));
}

async function updateRun(base44: any, runId: string, patch: Record<string, unknown>) {
  const clean = Object.fromEntries(
    Object.entries({ ...patch, updated_at: new Date().toISOString() }).filter(([, v]) => v !== undefined),
  );
  try {
    return await retryWithBackoff(() => base44.asServiceRole.entities.RoughMaterialRun.update(runId, clean), { maxRetries: 2 });
  } catch {
    return null;
  }
}

async function finishRun(base44: any, run: any, list: any) {
  const startedMs = parseMs(run.started_at);
  const durationSeconds = Math.max(1, Math.round((parseMs(list?.created_date) - startedMs) / 1000));
  if (list?.id && Number.isFinite(durationSeconds)) {
    // Same field the recordRoughMaterialGenerationTime helper writes, written directly
    // because this already runs with the service role.
    await retryWithBackoff(
      () => base44.asServiceRole.entities.RoughMaterialList.update(list.id, { generation_duration_seconds: durationSeconds }),
      { maxRetries: 2 },
    ).catch(() => {});
  }
  await updateRun(base44, run.id, {
    status: "completed",
    stage: "completed",
    stage_label: STAGE_PLAN.completed.label,
    progress_pct: 100,
    list_id: list?.id || "",
    list_item_count: Number(list?.item_count) || 0,
    duration_seconds: durationSeconds,
    completed_at: new Date().toISOString(),
    last_activity_at: new Date().toISOString(),
    error: "",
  });
}

async function failRun(base44: any, run: any, verdict: RunVerdict) {
  const message =
    verdict.state === "timed_out"
      ? "Generation ran past its time limit and was stopped. Nothing was saved — retry to start a fresh run."
      : `The advisor stopped before saving the list and did not finish after ${verdict.continuations} automatic continuations. Nothing was saved — retry to start a fresh run.`;
  await updateRun(base44, run.id, {
    status: "failed",
    error: message,
    elapsed_seconds: Math.round(verdict.elapsedMs / 1000),
    last_activity_at: verdict.last_activity_at || undefined,
  });
}

/** Claims the right to resume a stalled turn, so two ticks cannot continue the same run twice. */
async function claimContinuation(base44: any, runId: string, nowMs: number) {
  const fresh = await retryWithBackoff(() => base44.asServiceRole.entities.RoughMaterialRun.get(runId), { maxRetries: 2 }).catch(() => null);
  if (!fresh || fresh.status !== "running") return 0;
  if (nowMs - parseMs(fresh.last_nudge_at) < RUN_LIMITS.nudgeCooldownMs) return 0;
  const attempt = (fresh.continuations || 0) + 1;
  const claimed = await updateRun(base44, runId, {
    continuations: attempt,
    last_nudge_at: new Date(nowMs).toISOString(),
  });
  return claimed ? attempt : 0;
}

/**
 * One short, idempotent step for a run — it never waits for anything.
 *
 * It looks at the run, notices a saved list, reports progress, and when the advisor's turn
 * has ended before saveRoughMaterials was called it automatically continues the workflow.
 * The dialog (while open) and the scheduled sweep both call this, so a run keeps moving with
 * nobody watching it, and no one ever has to type "continue".
 */
/** Whitelisted progress reported by the panel that is driving a run it owns. */
function reportedProgress(reported: Record<string, any> | null, run: any) {
  if (!reported) return null;
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);
  return {
    stage: typeof reported.stage === "string" ? reported.stage : run.stage,
    stage_label: typeof reported.stage_label === "string" ? reported.stage_label : run.stage_label,
    // Monotonic, and never 100% until a list actually exists.
    progress_pct: Math.max(num(run.progress_pct), Math.min(95, num(reported.progress_pct))),
    tools_completed: num(reported.tools_completed),
    price_lookups: num(reported.price_lookups),
    continuations: num(reported.continuations),
    elapsed_seconds: Math.round((Date.now() - (parseMs(run.started_at) || Date.now())) / 1000),
  };
}

export async function tickRoughMaterialRun(
  base44: any,
  runId: string,
  { force = false, nowMs = Date.now(), progress = null }: { force?: boolean; nowMs?: number; progress?: Record<string, any> | null } = {},
) {
  const run = await retryWithBackoff(() => base44.asServiceRole.entities.RoughMaterialRun.get(runId), { maxRetries: 2 }).catch(() => null);
  if (!run || run.status !== "running") return { state: run?.status || "missing" };

  const startedMs = parseMs(run.started_at) || nowMs;

  // A saved list is the only thing that completes a run, so it always decides first.
  const savedList = await findRunSavedList(base44, run).catch(() => null);
  if (savedList) {
    await finishRun(base44, run, savedList);
    return { state: "completed", list_id: savedList.id || "" };
  }

  // The conversation belongs to whoever created it, so a run started in the app is driven by
  // that app panel: when we cannot read the conversation we record the progress the panel
  // reports and leave the continuing to it. Automated runs are ours, and we drive those.
  let conversation: any = null;
  let conversationError = "";
  if (run.conversation_id) {
    try {
      conversation = await retryWithBackoff(() => base44.asServiceRole.agents.getConversation(run.conversation_id), { maxRetries: 2 });
    } catch (error: any) {
      conversationError = String(error?.message || error);
    }
  }

  if (!conversation) {
    const reported = reportedProgress(progress, run);
    if (reported) await updateRun(base44, run.id, reported);
    return { state: "client_driven", reported: !!reported };
  }

  const messages: AgentMessage[] = conversation.messages || [];
  const verdict = evaluateRun({
    messages,
    nowMs,
    startedMs,
    savedList: null,
    continuations: run.continuations || 0,
    stallQuietMs: force ? 0 : RUN_LIMITS.stallQuietMs,
    answering: !!conversation.answering,
    conversationUpdatedAt: conversation.updated_date,
  });
  const progressPatch = deriveProgress({ messages, previousPct: run.progress_pct || 0 });

  if (verdict.state === "completed") {
    await finishRun(base44, run, savedList);
    return { state: "completed", list_id: savedList?.id || "" };
  }
  if (verdict.state === "exhausted" || verdict.state === "timed_out") {
    await failRun(base44, run, verdict);
    return { state: verdict.state, reason: verdict.reason };
  }

  const patch = {
    ...progressPatch,
    elapsed_seconds: Math.round(verdict.elapsedMs / 1000),
    last_activity_at: verdict.last_activity_at || undefined,
  };

  if (!verdict.shouldNudge) {
    await updateRun(base44, run.id, patch);
    return { state: verdict.state, reason: verdict.reason, progress_pct: progressPatch.progress_pct };
  }

  const attempt = await claimContinuation(base44, run.id, nowMs);
  if (!attempt) {
    await updateRun(base44, run.id, patch);
    return { state: "waiting", reason: "continuation_recently_sent" };
  }

  if (!conversation) {
    await updateRun(base44, run.id, { ...patch, error: `Could not read the run's conversation: ${conversationError || 'unavailable'}` });
    return { state: 'continuation_failed', reason: conversationError || 'conversation_unavailable' };
  }

  try {
    await retryWithBackoff(
      () =>
        base44.asServiceRole.agents.addMessage(conversation, {
          role: "user",
          content:
            verdict.reason === "wrap_up"
              ? wrapUpPrompt({
                  quoteNumber: run.quote_number,
                  attempt,
                  maxAttempts: RUN_LIMITS.maxContinuations,
                })
              : continuationPrompt({
                  quoteNumber: run.quote_number,
                  attempt,
                  maxAttempts: RUN_LIMITS.maxContinuations,
                }),
        }),
      { maxRetries: 2 },
    );
  } catch (error: any) {
    await updateRun(base44, run.id, { ...patch, error: `Could not continue the run: ${error?.message || error}` });
    return { state: "continuation_failed", reason: String(error?.message || error) };
  }
  return { state: "continued", attempt };
}

/** Every run still in flight — the scheduled sweep that keeps generation going with no dialog open. */
export async function sweepRoughMaterialRuns(base44: any, { limit = 10, nowMs = Date.now() }: { limit?: number; nowMs?: number } = {}) {
  const running = await retryWithBackoff(
    () => base44.asServiceRole.entities.RoughMaterialRun.filter({ status: "running" }),
    { maxRetries: 2 },
  ).catch(() => []);
  const results: Array<Record<string, unknown>> = [];
  for (const run of (running || []).slice(0, limit)) {
    results.push({ run_id: run.id, ...(await tickRoughMaterialRun(base44, run.id, { nowMs })) });
  }
  return results;
}