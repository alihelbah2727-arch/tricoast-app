import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { buildPlaywrightRows, linkRows, loadCaseMap } from '../../shared/regressionImport.ts';

/**
 * Manually import a Playwright JSON report into the QA module so automated
 * regression results sit beside manual test results. Every row of one import
 * shares a batch_id and run_at, which is what the Regression tab reads.
 *
 * The automated GitHub Actions path (importRegressionResults) reuses the same
 * shared parser, so the two never drift.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    let body = {};
    try {
      body = await req.json();
    } catch (error) {
      body = {};
    }

    let report = body.report;
    if (!report && body.json_text) {
      try {
        report = JSON.parse(body.json_text);
      } catch (error) {
        return Response.json({ error: 'The pasted report is not valid JSON.' }, { status: 400 });
      }
    }
    if (!report || typeof report !== 'object' || Array.isArray(report)) {
      return Response.json({ error: 'A Playwright JSON report is required.' }, { status: 400 });
    }

    const svc = base44.asServiceRole.entities;
    const release = String(body.release || '').trim();
    const environment = body.environment === 'Production' ? 'Production' : 'Staging';
    const appVersion = String(body.app_version || '').trim();
    const batchId = crypto.randomUUID();
    const importedAt = new Date().toISOString();
    const importerEmail = String(user.email || '').trim().toLowerCase();

    const caseBySpec = await loadCaseMap(svc);
    const coreRows = buildPlaywrightRows(report);
    linkRows(coreRows, caseBySpec);

    if (!coreRows.length) {
      return Response.json(
        { error: 'No test results were found in that report. Use the Playwright JSON reporter output (npx playwright test --reporter=json).' },
        { status: 400 }
      );
    }

    const rows = coreRows.map((row) => ({
      ...row,
      batch_id: batchId,
      release,
      environment,
      app_version: appVersion,
      imported_by_email: importerEmail,
      imported_by_name: user.full_name || '',
      imported_at: importedAt,
      linked_test_case_id: row.linked_test_case_id || '',
    }));

    for (let i = 0; i < rows.length; i += 400) {
      await svc.QARegressionResult.bulkCreate(rows.slice(i, i + 400));
    }

    const passed = rows.filter((row) => row.status === 'passed').length;
    const failed = rows.filter((row) => row.status === 'failed').length;
    const skipped = rows.filter((row) => row.status === 'skipped').length;

    return Response.json({
      batch_id: batchId,
      imported: rows.length,
      passed,
      failed,
      skipped,
      run_at: rows[0].run_at,
      release,
      environment,
      truncated: rows.length >= 3000,
      suites: Array.from(new Set(rows.map((row) => row.suite_name))),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}