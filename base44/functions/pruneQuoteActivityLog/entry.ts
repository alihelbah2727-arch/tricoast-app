import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// QuoteActivityLog is the second largest data set in the app (~580k rows) and the job
// activity feeds only ever look at recent history. Old entries are therefore pruned on a
// rolling window so the nightly database backup stays inside its 2-7 a.m. read window.
const RETENTION_DAYS = 60;

// Work done per invocation, kept inside the platform's five-minute request cap.
const BUDGET_MS = 235000;

const DAY_MS = 86400000;

// The platform allows 150 delete requests per 30 seconds per caller, so the deletes are
// paced under that with headroom for a run that starts while the previous one's window is
// still open: a burst is refused outright and wastes the invocation.
const DELETE_WINDOW_MS = 30000;
const DELETE_WINDOW_MAX = 120;

// A day with a burst of activity can be too large for one delete request, so a window that
// times out is halved until it fits.
const MIN_WINDOW_MS = 15 * 60000;

/** Paces the delete requests so the caller stays under its rate limit. */
function createDeletePacer(deadline: number) {
  const stamps: number[] = [];
  return async function takeSlot(): Promise<boolean> {
    while (Date.now() < deadline) {
      const now = Date.now();
      while (stamps.length && now - stamps[0] >= DELETE_WINDOW_MS) stamps.shift();
      if (stamps.length < DELETE_WINDOW_MAX) {
        stamps.push(now);
        return true;
      }
      const waitMs = Math.min(DELETE_WINDOW_MS - (now - stamps[0]) + 25, 1500);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    return false;
  };
}

// Stored timestamps have no zone suffix, so they are read as UTC to keep the day windows
// aligned with the values the backup and the feeds compare against.
function toMs(value: any): number {
  if (!value) return NaN;
  const text = String(value).trim();
  const trimmed = text.replace(/(\.\d{3})\d+/, '$1');
  const zoned = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(trimmed) ? trimmed : trimmed + 'Z';
  return Date.parse(zoned);
}

const iso = (ms: number) => new Date(ms).toISOString();

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin' && user.role !== 'data_admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const requested = Number(body.retention_days);
    const retentionDays = Number.isFinite(requested) && requested >= 1 ? requested : RETENTION_DAYS;
    const dryRun = body.dry_run === true;
    const cutoffMs = Date.now() - retentionDays * DAY_MS;
    const cutoff = iso(cutoffMs);
    const svc = base44.asServiceRole.entities;

    const oldestPage = await svc.QuoteActivityLog.filter({}, { sort: 'created_date', limit: 1 });
    const oldestMs = toMs((oldestPage?.items || [])[0]?.created_date);

    if (!Number.isFinite(oldestMs)) {
      return Response.json({ pruned: 0, cutoff, retention_days: retentionDays, done: true, message: 'No activity log entries.' });
    }
    if (oldestMs >= cutoffMs) {
      return Response.json({ pruned: 0, cutoff, retention_days: retentionDays, done: true, message: 'Nothing older than the retention window.' });
    }

    // Every day of history becomes one delete window, oldest first. Windows are small
    // enough for a single request and the whole backlog clears in a few hundred calls.
    const queue: Array<[number, number]> = [];
    for (let start = Math.floor(oldestMs / DAY_MS) * DAY_MS; start < cutoffMs; start += DAY_MS) {
      queue.push([start, Math.min(start + DAY_MS, cutoffMs)]);
    }

    const deadline = Date.now() + BUDGET_MS;
    const takeSlot = createDeletePacer(deadline);
    let prunedRows = 0;
    let windows = 0;
    let failures = 0;
    let stopReason = '';

    while (queue.length && Date.now() < deadline) {
      const [from, to] = queue.shift() as [number, number];
      const range = { created_date: { $gte: iso(from), $lt: iso(to) } };

      let rows = 0;
      try {
        rows = await svc.QuoteActivityLog.count(range);
      } catch {
        rows = 0;
      }
      if (rows === 0) continue;

      if (dryRun) {
        prunedRows += rows;
        windows += 1;
        continue;
      }

      if (!(await takeSlot())) {
        queue.unshift([from, to]);
        stopReason = 'budget spent';
        break;
      }

      let removed = false;
      let lastError = '';
      for (let attempt = 1; attempt <= 2 && !removed; attempt += 1) {
        try {
          await svc.QuoteActivityLog.deleteMany(range);
          removed = true;
        } catch (error) {
          lastError = String((error as Error)?.message || error);
          if (!/rate limit/i.test(lastError) || attempt === 2) break;
          await new Promise((resolve) => setTimeout(resolve, 5000));
          if (!(await takeSlot())) break;
        }
      }

      if (removed) {
        prunedRows += rows;
        windows += 1;
        stopReason = '';
      } else {
        failures += 1;
        stopReason = 'delete: ' + lastError.slice(0, 120);
        // A window too large for one request is split and retried piece by piece.
        if (to - from > MIN_WINDOW_MS) {
          const mid = from + Math.floor((to - from) / 2);
          queue.unshift([mid, to]);
          queue.unshift([from, mid]);
        }
      }
    }

    const done = queue.length === 0;

    return Response.json({
      pruned: prunedRows,
      windows,
      failures,
      stop: stopReason,
      windows_left: queue.length,
      cutoff,
      retention_days: retentionDays,
      dry_run: dryRun,
      done,
      more: !done,
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}