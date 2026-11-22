// Shared parsing + helpers for importing automated regression results into the
// QA module. Used by both importPlaywrightResults (manual paste) and
// importRegressionResults (GitHub Actions push), so the report-walking logic
// lives in one place and the two importers never drift apart.

export function pageItems(result) {
  if (Array.isArray(result)) return result;
  if (result && Array.isArray(result.items)) return result.items;
  return [];
}

export function normalizeStatus(status) {
  const value = String(status || '').toLowerCase();
  if (value === 'timedout') return 'timedout';
  if (value === 'passed' || value === 'failed' || value === 'skipped' || value === 'interrupted') return value;
  if (value === 'flaky') return 'flaky';
  return 'skipped';
}

export function suiteNameFromFile(file) {
  const base = String(file || '').split('/').pop() || '';
  return (
    base
      .replace(/\.e2e\.js$/, '')
      .replace(/\.spec\.js$/, '')
      .replace(/\.test\.js$/, '')
      .replace(/\.js$/, '') || 'suite'
  );
}

function isFileTitle(title, file) {
  if (!title) return true;
  if (file && title === file) return true;
  return /\.(js|ts|mjs|cjs)$/.test(title);
}

function firstLineError(text) {
  return String(text || '').split('\n')[0].slice(0, 500);
}

/** Build a QATestCase automation_spec -> id map for linking spec files to cases. */
export async function loadCaseMap(svc) {
  const map = new Map();
  try {
    const cases = pageItems(await svc.QATestCase.filter({ test_type: 'Automated' }, { limit: 200 }));
    cases.forEach((row) => {
      if (row.automation_spec) map.set(String(row.automation_spec).trim().toLowerCase(), row.id);
    });
  } catch (error) {
    // linking is a bonus — the import still completes without it
  }
  return map;
}

/** Set linked_test_case_id on each row from a spec-file -> case map. */
export function linkRows(rows, caseBySpec) {
  rows.forEach((row) => {
    const spec = String(row.spec_file || '').trim().toLowerCase();
    row.linked_test_case_id = spec ? caseBySpec.get(spec) || '' : '';
  });
  return rows;
}

/**
 * Walk a Playwright JSON report (npx playwright test --reporter=json) into flat
 * per-test rows. Each row carries the core fields; the caller adds batch/release/
 * importer/commit context before writing.
 */
export function buildPlaywrightRows(report) {
  const rows = [];
  if (!report || typeof report !== 'object' || Array.isArray(report)) return rows;
  const runAt = (report.stats && report.stats.startTime) || new Date().toISOString();
  const project =
    (report.config && report.config.projects && report.config.projects[0] && report.config.projects[0].name) || 'chromium';

  const walk = (suite, file, titles) => {
    if (!suite || rows.length >= 3000) return;
    const specFile = suite.file || file || '';
    const nextTitles = isFileTitle(suite.title, specFile) ? titles : titles.concat([suite.title]).filter(Boolean);

    (suite.specs || []).forEach((spec) => {
      if (rows.length >= 3000) return;
      const results = (spec.tests || []).flatMap((test) => test.results || []);
      const last = results[results.length - 1];
      const status = normalizeStatus(last ? last.status : spec.tests && spec.tests[0] && spec.tests[0].status);
      const errorMessage = last && last.error && last.error.message ? firstLineError(last.error.message) : '';
      const testName = nextTitles.concat([spec.title || 'Untitled test']).filter(Boolean).join(' \u203a ');

      rows.push({
        source: 'Playwright',
        suite_name: suiteNameFromFile(specFile),
        spec_file: specFile,
        test_name: testName,
        status,
        duration_ms: (last && last.duration) || 0,
        retries: last && typeof last.retry === 'number' ? last.retry : 0,
        project,
        run_at: runAt,
        error_message: errorMessage,
      });
    });

    (suite.suites || []).forEach((child) => walk(child, specFile, nextTitles));
  };

  (report.suites || []).forEach((suite) => walk(suite, '', []));
  return rows;
}

/**
 * Walk a Vitest JSON report (npx vitest run --reporter=json) into per-test rows.
 * Vitest emits a Jest-compatible object: testResults[] with assertionResults[].
 */
export function buildVitestRows(report) {
  const rows = [];
  if (!report || typeof report !== 'object' || Array.isArray(report)) return rows;
  const runAt = report.startTime ? new Date(Number(report.startTime)).toISOString() : new Date().toISOString();
  const testResults = Array.isArray(report.testResults) ? report.testResults : [];

  testResults.forEach((tr) => {
    const fullName = String(tr.name || '');
    // Normalize absolute runner paths to a repo-relative spec file so it can
    // match a QATestCase.automation_spec value (e.g. "tests/commissionRule.test.js").
    const specFile = fullName.replace(/^.*\/(tests\/.+)$/, '$1') || fullName;
    const suiteName = suiteNameFromFile(specFile);
    const suiteStatus = normalizeStatus(tr.status);
    const assertions = Array.isArray(tr.assertionResults) ? tr.assertionResults : [];

    if (!assertions.length) {
      rows.push({
        source: 'Vitest',
        suite_name: suiteName,
        spec_file: specFile,
        test_name: suiteName + ' (suite)',
        status: suiteStatus === 'skipped' ? 'skipped' : suiteStatus === 'passed' ? 'passed' : 'failed',
        duration_ms: Math.round(Number(tr.duration) || 0),
        retries: 0,
        project: 'node',
        run_at: runAt,
        error_message: Array.isArray(tr.failureMessages) && tr.failureMessages.length ? firstLineError(tr.failureMessages[0]) : '',
      });
      return;
    }

    assertions.forEach((a) => {
      const name =
        (Array.isArray(a.ancestorTitles) ? a.ancestorTitles : []).concat([a.title]).filter(Boolean).join(' \u203a ') ||
        a.fullName ||
        a.title ||
        suiteName;
      let status = normalizeStatus(a.status);
      if (/fail/i.test(String(a.status || ''))) status = 'failed';
      const errs = Array.isArray(a.failureMessages) ? a.failureMessages : [];
      rows.push({
        source: 'Vitest',
        suite_name: suiteName,
        spec_file: specFile,
        test_name: name,
        status,
        duration_ms: Math.round(Number(a.duration) || Number(tr.duration) || 0),
        retries: 0,
        project: 'node',
        run_at: runAt,
        error_message: errs.length ? firstLineError(errs[0]) : '',
      });
    });
  });

  return rows;
}