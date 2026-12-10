import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// QuoteActivityLog is the second largest data set in the app (~580k rows) and the job
// activity feeds only ever look at recent history. Old entries are therefore pruned on a
// rolling window so the nightly database backup stays inside its 2-7 a.m. read window.
const RETENTION_DAYS = 90;

// Work done per invocation, kept inside the platform's five-minute request cap.
const BUDGET_MS = 235000;

const DAY_MS = 86400000;

// The platform allows 150 delete requests per 30 seconds per caller, so the deletes are
// paced under that with headroom for a run that starts while the previous one's window is
// still open: a burst is refused outright and wastes the invocation.
const DELETE_WINDOW_MS = 30000;
const DELETE_WINDOW_MAX = 120;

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
    const cutoff = new Date(cutoffMs).toISOString();
    const svc = base44.asServiceRole.entities;

    const oldestPage = await svc.QuoteActivityLog.filter({}, { sort: 'created_date', limit: 1 });
    const oldestMs = toMs((oldestPage?.items || [])[0]?.created_date);

    if (!Number.isFinite(oldestMs)) {
      return Response.json({ pruned: 0, cutoff, retention_days: retentionDays, done: true, message: 'No activity log entries.' });
    }
    if (oldestMs >= cutoffMs) {
      return Response.json({ pruned: 0, cutoff, retention_days: retentionDays, done: true, message: 'Nothing older than the retention window.' });
    }

    const deadline = Date.now() + BUDGET_MS;
    const takeSlot = createDeletePacer(deadline);
    let cursor = Math.floor(oldestMs / DAY_MS) * DAY_MS;
    let prunedRows = 0;
    let windows = 0;
    let failures = 0;
    let stopReason = '';

    // One delete per day of history: the day windows are small enough for a single request
    // and the whole backlog clears in a few hundred paced calls.
    while (cursor < cutoffMs && Date.now() < deadline) {
      const end = Math.min(cursor + DAY_MS, cutoffMs);
      const range = {
        created_date: { $gte: new Date(cursor).toISOString(), $lt: new Date(end).toISOString() },
      };

      let rows = 0;
      try {
        rows = await svc.QuoteActivityLog.count(range);
      } catch {
        rows = 0;
      }

      if (rows > 0) {
        if (dryRun) {
          prunedRows += rows;
          windows += 1;
          cursor = end;
          continue;
        }
        if (!(await takeSlot())) {
          stopReason = 'budget spent';
          break;
        }
        let removed = false;
        for (let attempt = 1; attempt <= 3 && !removed; attempt += 1) {
          try {
            await svc.QuoteActivityLog.deleteMany(range);
            removed = true;
          } catch (error) {
            const message = String((error as Error)?.message || error);
            failures += 1;
            stopReason = 'delete: ' + message.slice(0, 120);
            if (!/rate limit/i.test(message) || attempt === 3) break;
            await new Promise((resolve) => setTimeout(resolve, 5000));
            if (!(await takeSlot())) break;
          }
        }
        if (!removed) break;
        prunedRows += rows;
        windows += 1;
        stopReason = '';
      }
      cursor = end;
    }

    const done = cursor >= cutoffMs;

    return Response.json({
      pruned: prunedRows,
      windows,
      failures,
      stop: stopReason,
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