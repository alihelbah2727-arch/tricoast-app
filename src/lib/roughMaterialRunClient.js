/**
 * Client-side companion to the rough materials run driver.
 *
 * A run's conversation belongs to whoever created it, so the panel that starts a run watches
 * the advisor's turns and continues them itself: whenever a turn ends before
 * saveRoughMaterials has been called, the panel sends the continuation that used to have to be
 * typed by hand. The server mirrors the progress into the run record, so the panel can be
 * closed and reopened without losing the run.
 */

const IN_FLIGHT = ['pending', 'running', 'in_progress'];
export const MAX_AUTO_CONTINUATIONS = 6;
const STALL_QUIET_MS = 90_000;
/** After this long without the conversation moving, a stuck "answering" flag is ignored. */
const ABSOLUTE_STALL_MS = 3 * 60_000;

/** Platform timestamps arrive without a zone and with microseconds. */
const parseTimestamp = (value) => {
  const raw = String(value || '').trim();
  if (!raw) return 0;
  const normalized = raw.replace(/(\.\d{3})\d+/, '$1');
  const withZone = /(z|[+-]\d{2}:?\d{2})$/i.test(normalized) ? normalized : `${normalized}Z`;
  const t = Date.parse(withZone);
  return Number.isFinite(t) ? t : 0;
};

const STAGE_FLOOR = {
  starting: 5,
  reading_scope: 15,
  reading_photos: 40,
  pricing: 55,
  validating: 85,
  saving: 95,
};

const STAGE_LABELS = {
  starting: 'Starting the advisor',
  reading_scope: 'Reading the scope of work',
  reading_photos: 'Interpreting photos and drawings',
  pricing: 'Pricing SKUs on homedepot.ca',
  validating: 'Running the pre-save rules check',
  saving: 'Saving the completed list',
};

/** The message that resumes a turn which ended before the list was saved. */
export function continuationText(quoteNumber, attempt) {
  return [
    `Automatic continuation ${attempt} of ${MAX_AUTO_CONTINUATIONS} for quote ${quoteNumber}.`,
    'Your previous turn ended before saveRoughMaterials was called, so this run is NOT complete.',
    'Resume the workflow now, in this same response, from exactly where you stopped:',
    '- Keep every material row you have already calculated. Do NOT repeat, re-list or re-price an item you already produced — repeating a row duplicates the purchase order.',
    '- Work through the remaining batches of the job (room by room, trade by trade) and keep going between batches without pausing.',
    '- Call lookupHomeDepotUnitPrice only for SKUs you have not priced yet in this run.',
    '- Finish with validateRoughMaterials, then call saveRoughMaterials exactly once with the FULL list (the rows you already produced plus the new rows).',
    '- Do not ask for confirmation, do not summarise a plan, and do not end your response until saveRoughMaterials has returned.',
  ].join('\n');
}

/** What the advisor's turn is doing, read straight off the conversation. */
export function conversationState(conversation) {
  const messages = conversation?.messages || [];
  const toolNames = new Set();
  let tools = 0;
  let lookups = 0;
  let inFlight = false;

  messages.forEach((m) => {
    (m?.tool_calls || []).forEach((tc) => {
      const name = String(tc?.name || '');
      if (name) toolNames.add(name);
      if (IN_FLIGHT.includes(String(tc?.status || '').toLowerCase())) inFlight = true;
      else tools += 1;
      if (name === 'lookupHomeDepotUnitPrice') lookups += 1;
    });
  });

  let stage = 'starting';
  if (toolNames.size) stage = 'reading_scope';
  if (toolNames.has('interpretQuoteAttachments')) stage = 'reading_photos';
  if (lookups) stage = 'pricing';
  if (toolNames.has('validateRoughMaterials')) stage = 'validating';
  if (toolNames.has('saveRoughMaterials')) stage = 'saving';

  const pricingPct = lookups ? 55 + Math.min(28, lookups * 2) : 0;

  // The conversation record is the run's heartbeat: agent messages carry no timestamps, and
  // "answering" is the agent telling us its turn is still open.
  const updatedMs = parseTimestamp(conversation?.updated_date);
  const quietMs = updatedMs ? Math.max(0, Date.now() - updatedMs) : 0;
  const answeringHolds = !!conversation?.answering && quietMs < ABSOLUTE_STALL_MS;

  return {
    messages,
    tools,
    lookups,
    inFlight: inFlight || answeringHolds,
    stage,
    stage_label: STAGE_LABELS[stage] || STAGE_LABELS.starting,
    progress_pct: Math.min(95, Math.round(Math.max(STAGE_FLOOR[stage] || 5, pricingPct))),
    quietMs,
    saved: toolNames.has('saveRoughMaterials'),
  };
}

/** A turn that has ended (no tool running) without the list being saved must continue. */
export function shouldAutoContinue(state, attempts) {
  if (attempts >= MAX_AUTO_CONTINUATIONS) return false;
  if (state.saved || state.inFlight) return false;
  return state.quietMs >= STALL_QUIET_MS;
}