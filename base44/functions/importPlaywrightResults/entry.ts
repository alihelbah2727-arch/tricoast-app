import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

const MAX_ROWS = 3000;
const INSERT_CHUNK = 400;

function pageItems(result) {
  if (Array.isArray(result)) return result;
  if (result && Array.isArray(result.items)) return result.items;
  return [];
}

function normalizeStatus(status) {
  const value = String(status || '').toLowerCase();
  if (value === 'timedout') return 'timedout';
  if (value === 'passed' || value === 'failed' || value === 'skipped' || value === 'interrupted') return value;
  if (value === 'flaky') return 'flaky';
  return 'skipped';
}

function suiteNameFromFile(file) {
  const base = String(file || '').split('/').pop() || '';
  return base.replace(/\.e2e\.js$/, '').replace(/\.spec\.js$/, '').replace(/\.js$/, '') || 'suite';
}

function isFileTitle(title, file) {
  if (!title) return true;
  if (file && title === file) return true;
  return /\.(js|ts|mjs|cjs)$/.test(title);
}

/**
 * Imports a Playwright JSON report into the QA module so automated regression
 * results sit beside manual test results. Every row of one import shares a
 * batch_id and run_at, which is what the Regression tab reads.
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
    const runAt = (report.stats && report.stats.startTime) || new Date().toISOString();
    const project = (report.config && report.config.projects && report.config.projects[0] && report.config.projects[0].name) || 'chromium';
    const batchId = crypto.randomUUID();
    const importedAt = new Date().toISOString();
    const importerEmail = String(user.email || '').trim().toLowerCase();

    // Map spec files to automated test cases so a spec result lands on its case.
    const caseBySpec = new Map();
    try {
      const cases = await svc.QATestCase.filter({ test_type: 'Automated' }, { limit: 200 });
      pageItems(cases).forEach((row) => {
        if (row.automation_spec) caseBySpec.set(String(row.automation_spec).trim().toLowerCase(), row.id);
      });
    } catch (error) {
      // linking is a bonus — the import still completes without it
    }

    const rows = [];
    const walk = (suite, file, titles) => {
      if (!suite || rows.length >= MAX_ROWS) return;
      const specFile = suite.file || file || '';
      const nextTitles = isFileTitle(suite.title, specFile) ? titles : titles.concat([suite.title]).filter(Boolean);

      (suite.specs || []).forEach((spec) => {
        if (rows.length >= MAX_ROWS) return;
        const results = (spec.tests || []).flatMap((test) => test.results || []);
        const last = results[results.length - 1];
        const status = normalizeStatus(last ? last.status : (spec.tests && spec.tests[0] && spec.tests[0].status));
        const errorMessage = last && last.error && last.error.message
          ? String(last.error.message).split('\n')[0].slice(0, 500)
          : '';
        const testName = nextTitles.concat([spec.title || 'Untitled test']).filter(Boolean).join(' › ');

        rows.push({
          batch_id: batchId,
          source: 'Playwright',
          suite_name: suiteNameFromFile(specFile),
          spec_file: specFile,
          test_name: testName,
          status,
          duration_ms: (last && last.duration) || 0,
          retries: last && typeof last.retry === 'number' ? last.retry : 0,
          project,
          run_at: runAt,
          release,
          environment,
          app_version: appVersion,
          error_message: errorMessage,
          linked_test_case_id: specFile ? caseBySpec.get(String(specFile).trim().toLowerCase()) || '' : '',
          imported_by_email: importerEmail,
          imported_by_name: user.full_name || '',
          imported_at: importedAt,
        });
      });

      (suite.suites || []).forEach((child) => walk(child, specFile, nextTitles));
    };

    (report.suites || []).forEach((suite) => walk(suite, '', []));

    if (!rows.length) {
      return Response.json(
        { error: 'No test results were found in that report. Use the Playwright JSON reporter output (npx playwright test --reporter=json).' },
        { status: 400 }
      );
    }

    for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
      await svc.QARegressionResult.bulkCreate(rows.slice(i, i + INSERT_CHUNK));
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
      run_at: runAt,
      release,
      environment,
      truncated: rows.length >= MAX_ROWS,
      suites: Array.from(new Set(rows.map((row) => row.suite_name))),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}