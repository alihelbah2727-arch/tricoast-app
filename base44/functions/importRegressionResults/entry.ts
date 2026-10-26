import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { secrets } from 'base44:runtime';
import { buildPlaywrightRows, buildVitestRows, linkRows, loadCaseMap, pageItems } from '../../shared/regressionImport.ts';
import { applyEvaluation } from '../../shared/releaseGate.ts';
import { fetchAll } from '../../shared/qaAccess.ts';
import { processRegressionFailures, notifyRegressionBugs, notifyReleaseBlockedByCritical } from '../../shared/autoRegressionBug.ts';

const INSERT_CHUNK = 400;

/**
 * Phase 3 automated import: GitHub Actions POSTs a Playwright or Vitest JSON
 * report here the moment a regression run finishes, so individual test results
 * land beside manual runs in the QA Dashboard and the Release Gate re-evaluates
 * automatically.
 *
 * Authentication is a shared bearer secret (QA_REGRESSION_IMPORT_TOKEN) mirrored
 * between this app secret and a GitHub Actions repository secret — no GitHub
 * token and no user session are involved, so nothing secret is ever exposed and
 * no production customer record is ever touched. The function writes only
 * QARegressionResult rows and re-evaluates QARelease records; it never reads or
 * mutates business data.
 */
export default async function (req) {
  try {
    const expected = secrets.get('QA_REGRESSION_IMPORT_TOKEN');
    if (!expected) return Response.json({ error: 'Import token is not configured.' }, { status: 500 });
    const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
    const token = String(authHeader).replace(/^Bearer\s+/i, '').trim();
    if (!token || token !== expected) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    // Two accepted shapes: a JSON envelope {source, run_id, ..., report} (used by
    // programmatic callers) or a raw report JSON body with the run context in
    // query params (used by the GitHub Actions curl step, which posts the report
    // file directly with --data @file).
    const url = new URL(req.url);
    const q = url.searchParams;
    const qp = (key) => String(q.get(key) || '').trim();

    let body = {};
    try {
      body = await req.json();
    } catch (error) {
      body = {};
    }

    const querySource = qp('source');
    const source = querySource
      ? querySource.toLowerCase() === 'vitest' ? 'vitest' : 'playwright'
      : String(body.source || '').toLowerCase() === 'vitest' ? 'vitest' : 'playwright';
    const sourceLabel = source === 'vitest' ? 'Vitest' : 'Playwright';

    let report = querySource ? body : body.report;
    if (!report && body.json_text) {
      try {
        report = JSON.parse(body.json_text);
      } catch (error) {
        return Response.json({ error: 'The report is not valid JSON.' }, { status: 400 });
      }
    }
    if (!report || typeof report !== 'object' || Array.isArray(report)) {
      return Response.json({ error: 'A ' + sourceLabel + ' JSON report is required.' }, { status: 400 });
    }

    const runId = qp('run_id') || qp('workflow_run_id') || String(body.run_id || body.workflow_run_id || '').trim();
    const runNumber = Number(qp('run_number') || body.run_number || 0) || 0;
    const commitSha = qp('commit_sha') || String(body.commit_sha || '').trim();
    const commitShort = commitSha ? commitSha.slice(0, 7) : '';
    const commitMessage = (qp('commit_message') || String(body.commit_message || '')).split('\n')[0].slice(0, 200);
    const branch = qp('branch') || String(body.branch || '').trim();
    const workflowName = qp('workflow_name') || String(body.workflow_name || 'Playwright + Vitest Regression').trim();
    const runUrl = qp('run_url') || String(body.run_url || '').trim();
    const triggerEvent = qp('trigger_event') || String(body.trigger_event || '').trim();
    const environment = (qp('environment') || body.environment) === 'Production' ? 'Production' : 'Staging';
    const appVersion = qp('app_version') || String(body.app_version || '').trim();

    const base44 = createClientFromRequest(req);
    const svc = base44.asServiceRole.entities;

    const coreRows = source === 'vitest' ? buildVitestRows(report) : buildPlaywrightRows(report);
    if (!coreRows.length) {
      return Response.json({ error: 'No test results were found in that report.' }, { status: 400 });
    }

    // Stable batch id per source + run: a retry or rerun of the same GitHub
    // Actions run reuses it, so the dedupe below replaces the previous rows
    // instead of creating duplicates. Different runs get their own batch.
    const batchId = runId ? sourceLabel.toLowerCase() + '-' + runId : crypto.randomUUID();
    const runAt = coreRows[0].run_at;
    const importedAt = new Date().toISOString();
    const importerEmail = 'github-actions@tricoast-os.com';
    const importerName = 'GitHub Actions';

    const caseBySpec = await loadCaseMap(svc);
    linkRows(coreRows, caseBySpec);

    // Release association: a run belongs to a commit; a release tied to that
    // commit inherits its version. Empty when no release is linked yet (the gate
    // still picks the results up by commit_sha).
    let releaseVersion = '';
    if (commitSha) {
      try {
        const matched = pageItems(await svc.QARelease.filter({ commit_sha: commitSha }, { limit: 10 }));
        if (matched.length) releaseVersion = String(matched[0].version || '').trim();
      } catch (error) {
        /* release link is a bonus */
      }
    }

    const rows = coreRows.map((row) => ({
      ...row,
      batch_id: batchId,
      run_at: runAt,
      release: releaseVersion,
      environment,
      app_version: appVersion,
      commit_sha: commitSha,
      commit_short: commitShort,
      workflow_run_id: runId,
      workflow_run_number: runNumber,
      workflow_name: workflowName,
      workflow_run_url: runUrl,
      branch,
      commit_message: commitMessage,
      trigger_event: triggerEvent,
      imported_by_email: importerEmail,
      imported_by_name: importerName,
      imported_at: importedAt,
      linked_test_case_id: row.linked_test_case_id || '',
    }));

    // Dedupe: replace any rows from a previous post of this same run.
    if (runId) {
      try {
        await svc.QARegressionResult.deleteMany({ batch_id: batchId });
      } catch (error) {
        /* ignore — bulkCreate still lands the fresh rows */
      }
    }
    const inserted = [];
    for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
      const chunk = await svc.QARegressionResult.bulkCreate(rows.slice(i, i + INSERT_CHUNK));
      if (Array.isArray(chunk)) chunk.forEach((r) => inserted.push(r));
    }

    // Phase 4: turn failed rows into QA bugs (create / update / reopen, deduped
    // by automation_key), then alert only on the discrete create/reopen events.
    const bugCtx = {
      commitSha, commitShort, commitMessage, branch,
      runId, runNumber, runUrl, workflowName,
      runAt, triggerEvent, environment, releaseVersion,
    };
    let regressionBugs = { created: [], reopened: [], updated: 0 };
    try {
      regressionBugs = await processRegressionFailures(base44, inserted.length ? inserted : rows, bugCtx);
      await notifyRegressionBugs(base44, (regressionBugs.created || []).concat(regressionBugs.reopened || []), bugCtx);
    } catch (error) {
      /* bug processing must never fail the regression import */
    }

    // Re-evaluate the Release Gate for every release built from this commit, so
    // the gate reflects the freshly imported results without a manual refresh.
    let reevaluated = 0;
    if (commitSha) {
      const casesRead = await fetchAll(svc.QATestCase, { archived: { $ne: true } }, '-created_date', 200, 4);
      const shared = { casesRead, commits: new Map() };
      const commitObj = {
        full_sha: commitSha,
        short_sha: commitShort,
        message: commitMessage,
        author: 'GitHub Actions',
        date: runAt,
        url: runUrl,
      };
      let releases = [];
      try {
        releases = pageItems(await svc.QARelease.filter({ commit_sha: commitSha }, { limit: 10 }));
      } catch (error) {
        releases = [];
      }
      const actor = { email: importerEmail, name: importerName };
      for (let i = 0; i < releases.length; i += 1) {
        const rel = releases[i];
        const cacheKey = String(rel.repo || 'tritech647/Tricoast-Os') + '#' + (rel.branch || 'main');
        if (!shared.commits.has(cacheKey)) shared.commits.set(cacheKey, commitObj);
        try {
          const updated = await applyEvaluation(base44, rel, shared, actor);
          reevaluated += 1;
          try { await notifyReleaseBlockedByCritical(base44, updated); } catch (e) { /* alert best-effort */ }
        } catch (error) {
          /* a failed re-eval must not fail the import */
        }
      }
    }

    const passed = rows.filter((row) => row.status === 'passed').length;
    const failed = rows.filter((row) => row.status === 'failed').length;
    const skipped = rows.filter((row) => row.status === 'skipped').length;

    return Response.json({
      batch_id: batchId,
      source: sourceLabel,
      imported: rows.length,
      passed,
      failed,
      skipped,
      run_at: runAt,
      commit_sha: commitSha,
      commit_short: commitShort,
      release: releaseVersion,
      run_id: runId,
      reevaluated_releases: reevaluated,
      regression_bugs_created: (regressionBugs.created || []).length,
      regression_bugs_reopened: (regressionBugs.reopened || []).length,
      regression_bugs_updated: regressionBugs.updated || 0,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}