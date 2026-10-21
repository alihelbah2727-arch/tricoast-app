/**
 * Shared driver for one Rough Materials Advisor generation run.
 *
 * The advisor is a conversational agent: it decides when its own turn ends, and on a
 * large job a turn can end before `saveRoughMaterials` has been called. That used to
 * leave a half-generated list sitting there until somebody typed "continue".
 *
 * This module owns the run from the outside. It watches the run's conversation and,
 * whenever the advisor's turn ends before the list has been saved, automatically
 * re-enters the workflow with a continuation prompt that resumes from the last
 * completed batch without repeating rows already produced. A run is only ever marked
 * completed when a saved RoughMaterialList for that quote actually exists — the list
 * itself is still written in one shot by saveRoughMaterials, exactly as before, so
 * nothing about how materials are calculated, priced or validated changes here.
 *
 * The decision functions are pure so the completion behaviour can be regression
 * tested without a live agent.
 */

import { retryWithBackoff } from "./retryWithBackoff.ts";

export const RUN_LIMITS = {
  /** Automatic continuations allowed per run before it is reported as failed. */
  maxContinuations: 6,
  /** How long the advisor may be silent before its turn is treated as ended. */
  stallQuietMs: 90_000,
  /** How often the driver re-reads the conversation and the saved lists. */
  pollMs: 8_000,
  /** Time given to the advisor to spin up again after a continuation. */
  nudgeSettleMs: 20_000,
  /** How long one background worker drives a run before handing it to a fresh one. */
  watchSliceMs: 240_000,
  /** Hard wall-clock ceiling for a single run. */
  maxRunMs: 20 * 60_000,
  /** A list saved within this window of the run start still counts as this run's. */
  completionGraceMs: 10_000,
  /** A run touched more recently than this is already being driven — leave it alone. */
  driverHeartbeatMs: 30_000,
};

const IN_FLIGHT_STATUSES = ["pending", "running", "in_progress"];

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
  const t = Date.parse(String(value || ""));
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
 * Pipeline progress for the UI. `previousPct` keeps the bar monotonic, so a run
 * never appears to go backwards between two reads.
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
 * The newest list saved at/after the run started. Lists from earlier runs are
 * ignored, so a re-generation can never be declared complete by its predecessor.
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
}: {
  messages?: AgentMessage[];
  nowMs?: number;
  startedMs?: number;
  savedList?: unknown;
  continuations?: number;
} = {}): RunVerdict {
  const elapsedMs = Math.max(0, nowMs - startedMs);
  const lastActivity = lastActivityMs(messages, startedMs);
  const quietMs = Math.max(0, nowMs - lastActivity);
  const stats = toolStats(messages);
  const agentSpoke = (messages || []).some((m) => m?.role === "assistant");

  const base = {
    elapsedMs,
    quietMs,
    continuations,
    tools_completed: stats.toolsCompleted,
    price_lookups: stats.priceLookups,
    in_flight: stats.inFlight,
    last_activity_at: lastActivity ? new Date(lastActivity).toISOString() : "",
  };

  if (savedList) return { ...base, state: "completed", shouldNudge: false, reason: "list_saved" };
  if (elapsedMs > RUN_LIMITS.maxRunMs) return { ...base, state: "timed_out", shouldNudge: false, reason: "run_time_exceeded" };
  if (stats.inFlight) return { ...base, state: "waiting", shouldNudge: false, reason: "tool_in_flight" };
  if (quietMs < RUN_LIMITS.stallQuietMs) {
    return { ...base, state: "waiting", shouldNudge: false, reason: agentSpoke ? "turn_in_progress" : "starting" };
  }
  if (continuations >= RUN_LIMITS.maxContinuations) {
    return { ...base, state: "exhausted", shouldNudge: false, reason: "continuation_limit_reached" };
  }
  return {
    ...base,
    state: "stalled",
    shouldNudge: true,
    reason: agentSpoke ? "turn_ended_before_save" : "no_agent_activity",
  };
}

/** The message that opens a run — the same request the advisor was always given. */
export function kickoffPrompt(quoteNumber = "", renovationType = ""): string {
  return `Generate rough materials for quote ${quoteNumber}, renovation type: ${renovationType || "N/A"}`;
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

/** Rough materials saved for this run's quote, or null. */
export async function findRunSavedList(base44: any, run: any) {
  const query = run?.quote_id ? { quote_id: run.quote_id } : { quote_number: run?.quote_number };
  if (!query.quote_id && !query.quote_number) return null;
  const lists = await retryWithBackoff(() => base44.asServiceRole.entities.RoughMaterialList.filter(query), { maxRetries: 2 });
  return completedListForRun(lists || [], parseMs(run?.started_at));
}

async function updateRun(base44: any, runId: string, patch: Record<string, unknown>) {
  const clean = Object.fromEntries(Object.entries({ ...patch, updated_at: new Date().toISOString() }).filter(([, v]) => v !== undefined));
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
    // because this driver already runs with the service role.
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

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Drives one run in the background: watches for the saved list, auto-continues the
 * advisor when its turn ends early, and hands the run to a fresh worker if it needs
 * longer than one worker may live. Safe to call again for the same run — the status
 * guard makes a duplicate driver a no-op.
 */
export async function driveRoughMaterialRun(base44: any, runId: string, { force = false }: { force?: boolean } = {}) {
  const run = await retryWithBackoff(() => base44.asServiceRole.entities.RoughMaterialRun.get(runId), { maxRetries: 2 }).catch(() => null);
  if (!run || run.status !== "running") return { state: run?.status || "missing" };

  // Single-driver guard: a run that was touched moments ago already has a worker
  // driving it. A second driver would risk a duplicate continuation, so it stands down.
  // `force` is only ever passed by the dying worker handing its own run over.
  if (!force && Date.now() - parseMs(run.updated_at) < RUN_LIMITS.driverHeartbeatMs) {
    return { state: "already_driven" };
  }

  const startedMs = parseMs(run.started_at) || Date.now();
  const sliceEnd = Date.now() + RUN_LIMITS.watchSliceMs;
  let conversationId = run.conversation_id;
  let conversation: any = null;

  while (Date.now() < sliceEnd) {
    const savedList = await findRunSavedList(base44, { ...run, started_at: run.started_at }).catch(() => null);

    if (!conversation && conversationId) {
      conversation = await retryWithBackoff(() => base44.asServiceRole.agents.getConversation(conversationId), { maxRetries: 2 }).catch(() => null);
    }
    const messages: AgentMessage[] = conversation?.messages || [];

    const now = Date.now();
    const verdict = evaluateRun({
      messages,
      nowMs: now,
      startedMs,
      savedList,
      continuations: run.continuations || 0,
    });
    const progress = deriveProgress({ messages, previousPct: run.progress_pct || 0 });

    if (verdict.state === "completed") {
      await finishRun(base44, run, savedList);
      return { state: "completed", list_id: savedList?.id || "" };
    }
    if (verdict.state === "exhausted" || verdict.state === "timed_out") {
      await failRun(base44, run, verdict);
      return { state: verdict.state, reason: verdict.reason };
    }

    if (verdict.shouldNudge) {
      const attempt = (run.continuations || 0) + 1;
      try {
        if (!conversation && conversationId) {
          conversation = await base44.asServiceRole.agents.getConversation(conversationId);
        }
        await retryWithBackoff(
          () =>
            base44.asServiceRole.agents.addMessage(conversation, {
              role: "user",
              content: continuationPrompt({
                quoteNumber: run.quote_number,
                attempt,
                maxAttempts: RUN_LIMITS.maxContinuations,
              }),
            }),
          { maxRetries: 2 },
        );
      } catch (error: any) {
        await failRun(base44, run, { ...verdict, state: "timed_out", continuations: attempt });
        return { state: "failed", reason: `continuation_failed: ${error?.message || error}` };
      }
      const updated = await updateRun(base44, run.id, {
        continuations: attempt,
        ...progress,
        elapsed_seconds: Math.round(verdict.elapsedMs / 1000),
        last_activity_at: new Date().toISOString(),
      });
      if (updated) Object.assign(run, updated, { continuations: attempt });
      await sleep(RUN_LIMITS.nudgeSettleMs);
    } else {
      const updated = await updateRun(base44, run.id, {
        ...progress,
        elapsed_seconds: Math.round(verdict.elapsedMs / 1000),
        last_activity_at: verdict.last_activity_at || undefined,
      });
      if (updated) Object.assign(run, updated);
      await sleep(RUN_LIMITS.pollMs);
    }
  }

  // This worker's slice is over: hand the same run to a fresh worker so it keeps
  // driving to completion even if the dialog (or the whole tab) was closed.
  try {
    await base44.asServiceRole.functions.invoke("generateRoughMaterialsOnP1", {
      run_id: run.id,
      resume_token: run.resume_token,
      source: "background",
    });
  } catch (error: any) {
    await updateRun(base44, run.id, { error: `Background hand-off failed: ${error?.message || error}` });
  }
  return { state: "handed_off" };
}