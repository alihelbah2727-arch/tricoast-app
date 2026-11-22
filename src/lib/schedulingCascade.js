// Pure helpers for the Scheduling Hub cascading filters.
// Derives a job's project stage, start-week bucket, territory and scheduling
// status from existing Quote fields — no duplicate entities or grouping records.

export const STAGE_VALUES = [
  'Tentative', 'Confirmed', 'Scheduled', 'In Progress', 'On Hold', 'Completed', 'Cancelled',
];

export const START_WEEK_OPTIONS = [
  { value: 'all', label: 'All Start Dates' },
  { value: 'overdue', label: 'Overdue / Already Started' },
  { value: 'this_week', label: 'Starting This Week' },
  { value: 'week_1', label: 'Starting in 1 Week' },
  { value: 'week_2', label: 'Starting in 2 Weeks' },
  { value: 'week_3', label: 'Starting in 3 Weeks' },
  { value: 'week_4', label: 'Starting in 4 Weeks' },
  { value: 'week_5', label: 'Starting in 5 Weeks' },
  { value: 'week_6', label: 'Starting in 6 Weeks' },
  { value: 'more_6', label: 'More Than 6 Weeks Out' },
  { value: 'none', label: 'No Start Date' },
  { value: 'next_6_weeks', label: 'Within the Next 6 Weeks' },
];

export const SCHED_STATUS_VALUES = [
  'Needs Action', 'Ready to Schedule', 'Scheduled', 'Completed',
];

// Monday-based start of week (local time). The app runs in the organization's
// configured timezone (America/Toronto), so Date arithmetic lands on the right
// calendar-day boundaries without an explicit TZ library.
export function startOfWeek(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0 = Sun … 6 = Sat
  const diff = day === 0 ? -6 : 1 - day; // back up to Monday
  d.setDate(d.getDate() + diff);
  return d;
}

// Earliest known start date for a job — earliest of job_start_date and any
// booked trade start date. Returns a 'YYYY-MM-DD' string or null.
export function getJobStartDate(q) {
  const candidates = [];
  if (q.job_start_date) candidates.push(q.job_start_date);
  const dates = q.trade_start_dates || {};
  Object.values(dates).forEach(v => {
    if (!v) return;
    const d = typeof v === 'object' ? v.date : v;
    if (d) candidates.push(d);
  });
  if (!candidates.length) return null;
  candidates.sort();
  return candidates[0];
}

// Single start-week bucket per job (a job appears in only one category).
export function getStartWeekCategory(q, now = new Date()) {
  const ds = getJobStartDate(q);
  if (!ds) return 'none';
  const d = new Date(ds + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return 'none';
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  if (d < todayStart) return 'overdue';
  const weekDiff = Math.round(
    (startOfWeek(d).getTime() - startOfWeek(now).getTime()) / (7 * 24 * 60 * 60 * 1000)
  );
  if (weekDiff <= 0) return 'this_week';
  if (weekDiff >= 7) return 'more_6';
  return `week_${weekDiff}`;
}

export function matchesStartWeek(q, value, now = new Date()) {
  if (value === 'all') return true;
  const cat = getStartWeekCategory(q, now);
  if (value === 'next_6_weeks') {
    return ['this_week', 'week_1', 'week_2', 'week_3', 'week_4', 'week_5', 'week_6'].includes(cat);
  }
  return cat === value;
}

// Project stage — one per job, derived from status, completion, start dates.
export function getProjectStage(q, completedSet) {
  if (q.status === 'Cancelled') return 'Cancelled';
  if (completedSet?.has(q.id)) return 'Completed';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (q.job_start_date) {
    const jsd = new Date(q.job_start_date + 'T12:00:00');
    if (!Number.isNaN(jsd.getTime()) && jsd <= today) return 'In Progress';
    return 'Scheduled';
  }
  const dates = q.trade_start_dates || {};
  const entries = Object.values(dates).filter(Boolean);
  if (entries.length === 0) return 'On Hold';
  const hasTentative = entries.some(e => typeof e === 'object' ? e?.type === 'tentative' : false);
  const allConfirmed = entries.every(e => typeof e === 'object' ? e?.type === 'confirmed' : true);
  if (allConfirmed && !hasTentative) return 'Confirmed';
  return 'Tentative';
}

export function getTerritory(q) {
  return q.region || 'unassigned';
}

// Assigned contractor names from the quote-level trade_contractors map.
export function getAssignedContractors(q) {
  const tc = q.trade_contractors || {};
  return Array.from(new Set(Object.values(tc).filter(Boolean)));
}

// Contractors assigned to a job from BOTH sources, labelled by trade: the
// quote-level trade_contractors map plus the contractor chosen on each trade's
// scope card (which is stored on that trade's line items, not on the quote).
export function getAssignedContractorRows(q, scopeCardRows = []) {
  const rows = [];
  const seen = new Set();
  const add = (trade, name) => {
    const n = (name || '').trim();
    if (!n) return;
    const key = `${trade || ''}|${n}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ trade: trade || '', name: n });
  };
  Object.entries(q.trade_contractors || {}).forEach(([trade, name]) => add(trade, name));
  scopeCardRows.forEach(r => add(r.trade, r.name));
  return rows;
}

export function hasSchedulingConflict(q) {
  return getConflictReasons(q).length > 0;
}

// Returns the discrete, human-readable reasons a job is flagged as a scheduling
// conflict. Kept in sync with the boolean check above — any job with at least
// one reason here is a conflict. Surface these to the user when the Conflicts
// cascading filter is active so they can see *what* the conflicts are.
export function getConflictReasons(q, now = new Date()) {
  const reasons = [];

  if (q.scope_change_for_scheduling) {
    reasons.push({
      key: 'scope_change',
      label: 'Scope changed after sold',
      detail: q.scope_change_for_scheduling_note
        ? `Latest scope change: "${q.scope_change_for_scheduling_note}"`
        : 'After-sold notes were updated — scheduling must re-confirm the trade scope before booking trades.',
    });
  }

  const ds = getJobStartDate(q);
  if (ds) {
    const d = new Date(ds + 'T12:00:00');
    if (!Number.isNaN(d.getTime())) {
      const days = (d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
      // Any job with a start date whose contractor acceptance hasn't been
      // verified is a scheduling conflict — not just near-term starts.
      if (!q.contractor_acceptance_verified) {
        const when = d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
        const tense = days < 0 ? 'started on' : 'starts';
        reasons.push({
          key: 'acceptance_unverified',
          label: 'Contractor acceptance not verified',
          detail: `Job ${tense} ${when} — contractor acceptance must be verified before scheduling.`,
        });
      }
    }
  }

  return reasons;
}

// "Unassigned trades": a scheduled trade (one with a booked start date) that
// has no contractor assigned on the quote-level trade_contractors map. Flags
// partial gaps too — e.g. 1 of 4 trades booked with a date but no contractor —
// not just the total absence of any contractor. When no trades are scheduled
// yet, falls back to "no contractor assigned at all".
export function hasUnassignedTrades(q) {
  const tc = q.trade_contractors || {};
  const dates = q.trade_start_dates || {};
  const scheduledTrades = Object.keys(dates).filter(k => {
    const v = dates[k];
    return v && (typeof v === 'object' ? !!v.date : !!v);
  });
  if (scheduledTrades.length === 0) {
    return Object.values(tc).filter(Boolean).length === 0;
  }
  return scheduledTrades.some(k => !tc[k]);
}

// Scheduling status is derived from trade start dates and material readiness.
// `materialReady` is computed by the caller from live material line items
// (all PO materials sent AND every Online material has an ETA) — the legacy
// scheduling_ready flag is no longer a prerequisite.
export function getSchedulingStatus(q, completedSet, materialReady = false) {
  if (completedSet?.has(q.id)) return 'Completed';
  const dates = q.trade_start_dates || {};
  // Only a *confirmed* trade start date counts as Scheduled. Tentative-only
  // dates (or bare date strings, which normalize to tentative) do not make a
  // job ready to start — they stay in Ready-to-Schedule / Needs-Action.
  const hasConfirmed = Object.values(dates).some(v => {
    if (!v) return false;
    return typeof v === 'object' ? v?.type === 'confirmed' : false;
  });
  if (hasConfirmed) return 'Scheduled';
  if (materialReady) return 'Ready to Schedule';
  return 'Needs Action';
}