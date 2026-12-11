import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Regression history is the single largest data set in the app (hundreds of thousands of
// rows per month) and the QA screens only ever show the newest run of each source. Old
// batches are therefore pruned on a rolling window so the nightly database backup stays
// inside its 2-7 a.m. read window instead of spilling into a second night.
const RETENTION_DAYS = 7;

// Work done per invocation, kept inside the platform's five-minute request cap. A large
// backlog is cleared over a few invocations instead of one request running out of time.
const DELETE_BUDGET_MS = 275000;

const DAY_MS = 86400000;

// Records read per page. The API caps a page at 500.
const PAGE_LIMIT = 500;

// The platform allows 150 delete requests per 30 seconds per caller, and one batch delete
// can count as more than one request when the batch is large. The deletes are therefore
// paced at roughly a third of that ceiling, so even a run that overlaps another, or a batch
// that counts several times, stays under the limit instead of being refused outright.
const DELETE_WINDOW_MS = 30000;
const DELETE_WINDOW_MAX = 45;

// The history is split into this many date ranges that are pruned at the same time, so the
// oldest results are cleared several times faster than one page at a time would allow.
const DELETE_WORKERS = 6;

const SOURCES = ['Playwright', 'Vitest', 'Manual'];

/** Paces the delete requests across every worker so the caller stays under its rate limit. */
function createDeletePacer(deadline) {
  const stamps = [];
  return async function takeSlot() {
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

async function pruneRange(svc, fromIso, toIso, protectedBatches, protectedCommits, deadline, takeSlot) {
  let prunedRows = 0;
  let prunedBatches = 0;
  let cleared = false;
  let pages = 0;
  let failures = 0;
  let stopReason = '';

  while (Date.now() < deadline) {
    let page = null;
    try {
      page = await svc.QARegressionResult.filter(
        { run_at: { $gte: fromIso, $lt: toIso } },
        { limit: PAGE_LIMIT }
      );
    } catch (error) {
      stopReason = 'read: ' + String(error?.message || error).slice(0, 120);
      break;
    }
    pages += 1;
    const items = page?.items || [];
    if (!items.length) {
      cleared = true;
      break;
    }

    // Rows arrive in whole batches, so one page normally names a single batch: delete what
    // this page names and ask again, which then returns the next rows in the range.
    const batches = new Map();
    for (const row of items) {
      if (!row.batch_id) continue;
      if (protectedBatches.has(row.batch_id)) continue;
      if (row.commit_sha && protectedCommits.has(row.commit_sha)) continue;
      batches.set(row.batch_id, (batches.get(row.batch_id) || 0) + 1);
    }

    // Everything on this page must be kept: asking again would return the same rows.
    if (!batches.size) {
      stopReason = 'page kept';
      break;
    }

    let deletedThisPage = 0;
    for (const [batchId, rowCount] of batches) {
      if (!(await takeSlot())) {
        stopReason = 'budget spent';
        return { prunedRows, prunedBatches, cleared, pages, failures, stopReason };
      }
      let removed = false;
      // One patient retry only: a refused batch is waited out and then left for the next
      // invocation rather than retried in a burst that keeps the caller over its limit.
      for (let attempt = 1; attempt <= 2 && !removed; attempt += 1) {
        try {
          await svc.QARegressionResult.deleteMany({ batch_id: batchId });
          removed = true;
        } catch (error) {
          const message = String(error?.message || error);
          failures += 1;
          stopReason = 'delete: ' + message.slice(0, 120);
          // A refused batch is paced again after a longer pause; any other error ends this
          // range so the next invocation can pick it up instead of hammering the request.
          if (!/rate limit/i.test(message) || attempt === 2) break;
          await new Promise((resolve) => setTimeout(resolve, 15000));
          if (!(await takeSlot())) break;
        }
      }
      if (removed) {
        prunedBatches += 1;
        prunedRows += rowCount;
        deletedThisPage += 1;
        stopReason = '';
      }
    }
    if (!deletedThisPage) break;
  }

  return { prunedRows, prunedBatches, cleared, pages, failures, stopReason };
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

    const total = await svc.QARegressionResult.count({});
    const withinWindow = await svc.QARegressionResult.count({ run_at: { $gte: cutoff } });

    // Nothing inside the window would mean the suite has been idle for longer than the
    // retention period. Deleting the whole history then would empty the QA screens, so the
    // run stops and keeps everything instead.
    if (withinWindow === 0) {
      return Response.json({
        pruned: 0,
        remaining: total,
        cutoff,
        retention_days: retentionDays,
        done: true,
        message: 'No regression results inside the retention window — history kept as it is.',
      });
    }

    // Batches the QA screens and the Release Gate still need, even once they fall outside
    // the window: the newest run of each source, and any run built from a release's linked
    // commit (the gate only counts results from that exact commit).
    const protectedBatches = new Set();
    await Promise.allSettled(
      SOURCES.map(async (source) => {
        const newest = await svc.QARegressionResult.filter({ source }, { sort: '-run_at', limit: 1 });
        const row = (newest?.items || [])[0];
        if (row?.batch_id) protectedBatches.add(row.batch_id);
      })
    );

    const protectedCommits = new Set();
    const releases = await svc.QARelease.list('-created_date', 100).catch(() => []);
    for (const release of Array.isArray(releases) ? releases : []) {
      if (release?.commit_sha) protectedCommits.add(release.commit_sha);
    }

    const oldRows = await svc.QARegressionResult.count({ run_at: { $lt: cutoff } });

    if (dryRun) {
      return Response.json({
        pruned: 0,
        would_prune: oldRows,
        protected_batches: protectedBatches.size,
        protected_commits: protectedCommits.size,
        remaining: total,
        cutoff,
        retention_days: retentionDays,
        dry_run: true,
        done: false,
      });
    }

    if (!oldRows) {
      return Response.json({
        pruned: 0,
        remaining: total,
        cutoff,
        retention_days: retentionDays,
        done: true,
      });
    }

    const oldestPage = await svc.QARegressionResult.filter({}, { sort: 'run_at', limit: 1 });
    const oldestMs = new Date((oldestPage?.items || [])[0]?.run_at || cutoff).getTime();
    const deadline = Date.now() + DELETE_BUDGET_MS;
    const takeSlot = createDeletePacer(deadline);
    const span = Math.max(DAY_MS, Math.ceil((cutoffMs - oldestMs) / DELETE_WORKERS));

    const ranges = [];
    for (let index = 0; index < DELETE_WORKERS; index += 1) {
      const from = oldestMs + index * span;
      const to = Math.min(oldestMs + (index + 1) * span, cutoffMs);
      if (from < to) ranges.push([new Date(from).toISOString(), new Date(to).toISOString()]);
    }

    const results = await Promise.all(
      ranges.map(([from, to]) =>
        pruneRange(svc, from, to, protectedBatches, protectedCommits, deadline, takeSlot).catch((error) => ({
          prunedRows: 0,
          prunedBatches: 0,
          cleared: false,
          pages: 0,
          failures: 1,
          stopReason: String(error?.message || error).slice(0, 120),
        }))
      )
    );

    const remaining = await svc.QARegressionResult.count({});
    const stillOld = await svc.QARegressionResult.count({ run_at: { $lt: cutoff } });

    return Response.json({
      pruned: Math.max(0, total - remaining),
      pruned_batches: results.reduce((sum, result) => sum + result.prunedBatches, 0),
      remaining,
      still_old: stillOld,
      cutoff,
      retention_days: retentionDays,
      done: stillOld === 0,
      more: stillOld > 0,
      workers: results.map((result) => ({
        pruned: result.prunedRows,
        pages: result.pages,
        failures: result.failures,
        cleared: result.cleared,
        stop: result.stopReason || '',
      })),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}