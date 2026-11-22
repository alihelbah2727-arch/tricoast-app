/**
 * Coverage: base44/shared/releaseGate.ts, qaAccess.ts, qaEmail.ts, regressionImport.ts.
 * Findings: S20 (escape helpers that replace each character with itself) — confirmed in
 * two more places: qaEmail.ts:15-20 escapeHtml is a no-op, so a bug title like
 * "<img onerror=...>" goes raw into the QA email.
 * CURRENT BEHAVIOUR (not called a bug): a standing approval is only invalidated for failing
 * criteria when the GitHub commit could be read (releaseGate.ts "currentSha && failing");
 * if GitHub is unreachable the record keeps approved:true while its status is "Blocked".
 *
 * Plain English: the QA Release Gate decides whether a release may ship: 100% critical tests
 * passing, >=95% pass rate, no Not-Run/Blocked tests, no open Critical bugs, High bugs only
 * with a waiver, green Playwright + Vitest imports for the release's commit, all affected
 * workflows retested and no open finance/contract/security issues. These tests feed it
 * synthetic QA data and check each gate, the status, the approval invalidation and the
 * import parsers for Playwright / Vitest JSON reports.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { createFakeBase44, activate, deactivate } from '../harness/index.js';
import {
  OPEN_BUG_STATUSES,
  PROTECTED_MODULES,
  PASS_RATE_FLOOR,
  latestCommit,
  collectReleaseFacts,
  evaluateRelease,
  statusFor,
  applyEvaluation,
} from '../../base44/shared/releaseGate.ts';
import * as qa from '../../base44/shared/qaAccess.ts';
import * as qaEmail from '../../base44/shared/qaEmail.ts';
import * as ri from '../../base44/shared/regressionImport.ts';

let env;
afterEach(() => deactivate());
const SHA = 'abcdef1234567890abcdef1234567890abcdef12';
const githubCommit = [{ sha: SHA, html_url: 'https://github.test/c/abcdef1', commit: { message: 'Fix tax\n\nbody', author: { name: 'Dev One', date: '2026-11-20T10:00:00Z' } } }];

function setup(data = {}, fetchResponders = []) {
  env = createFakeBase44({ data, fetch: fetchResponders, connectors: { github: { accessToken: 'gh-token' } } });
  activate(env);
  return env.client;
}

describe('qaAccess', () => {
  it('roles, admin check, email normalisation and page extraction', () => {
    expect(qa.isQaStaff({ role: 'finance' })).toBe(true);
    expect(qa.isQaStaff({ role: 'subcontractor' })).toBe(false);
    expect(qa.isQaStaff({ role: 'contractor' })).toBe(false);
    expect(qa.isQaStaff(null)).toBe(false);
    expect(qa.isQaStaff({})).toBe(false);
    expect(qa.isAdmin({ role: 'data_admin' })).toBe(true);
    expect(qa.isAdmin({ role: 'sales_manager' })).toBe(false);
    expect(qa.isAdmin(null)).toBe(false);
    expect(qa.normalizeEmail('  A@B.test ')).toBe('a@b.test');
    expect(qa.normalizeEmail(null)).toBe('');
    expect(qa.pageItems([1])).toEqual([1]);
    expect(qa.pageItems({ items: [2] })).toEqual([2]);
    expect(qa.pageItems(null)).toEqual([]);
  });

  it('fetchAll pages until has_more is false, and flags an incomplete read at the page cap', async () => {
    const rows = Array.from({ length: 5 }, (_, i) => ({ id: 'r' + i, k: 1 }));
    const base44 = setup({ QABug: rows });
    const full = await qa.fetchAll(base44.asServiceRole.entities.QABug, {}, 'id', 2, 5);
    expect(full).toMatchObject({ complete: true });
    expect(full.items.map((r) => r.id)).toEqual(['r0', 'r1', 'r2', 'r3', 'r4']);
    const capped = await qa.fetchAll(base44.asServiceRole.entities.QABug, {}, 'id', 2, 2);
    expect(capped).toMatchObject({ complete: false });
    expect(capped.items).toHaveLength(4);
  });

  it('IT managers come from QA settings, else every admin; admins always count', async () => {
    let base44 = setup({ QASettings: [{ it_manager_emails: [' IT@Example.test ', 'it@example.test', ''] }] });
    expect(await qa.resolveItManagers(base44)).toEqual({ emails: ['it@example.test'], source: 'settings' });
    expect(await qa.isItManager(base44, { email: 'It@example.test', role: 'user' })).toBe(true);
    expect(await qa.isItManager(base44, { email: 'other@example.test', role: 'user' })).toBe(false);
    expect(await qa.isItManager(base44, { role: 'admin' })).toBe(true);
    expect(await qa.isItManager(base44, { role: 'user' })).toBe(false);
    deactivate();
    env = createFakeBase44({ users: [{ email: 'Boss@example.test', role: 'admin' }, { email: 'rep@example.test', role: 'user' }] });
    base44 = env.client;
    expect(await qa.resolveItManagers(base44)).toEqual({ emails: ['boss@example.test'], source: 'admins' });
    const broken = { asServiceRole: { entities: { QASettings: { list: async () => { throw new Error('x'); } }, User: { list: async () => { throw new Error('y'); } } } } };
    expect(await qa.resolveItManagers(broken)).toEqual({ emails: [], source: 'none' });
  });
});

describe('qaEmail', () => {
  it('normalises emails and page results', () => {
    expect(qaEmail.normalizeEmail(' X@Y.test ')).toBe('x@y.test');
    expect(qaEmail.normalizeEmail(undefined)).toBe('');
    expect(qaEmail.pageItems({ items: [1] })).toEqual([1]);
    expect(qaEmail.pageItems('x')).toEqual([]);
  });

  it('builds the envelope with rows, optional subheading and link', () => {
    const html = qaEmail.buildQaEmailHtml({ heading: 'Critical bug', subheading: 'Release 1.2', rows: [['Bug', 'QA-12'], ['Module', 'Finance']], linkHref: 'https://app.test/qa' });
    expect(html).toContain('<h2 style="margin:0;font-size:18px">Critical bug</h2>');
    expect(html).toContain('Release 1.2</p></div>');
    expect(html).toContain('>QA-12</td>');
    expect(html).toContain('href="https://app.test/qa"');
    expect(html).toContain('Open the QA Dashboard');
    expect(html).toContain('Sent from Tri Coast OS — QA module.');
    const bare = qaEmail.buildQaEmailHtml({ heading: 'H', rows: null });
    expect(bare).not.toContain('<a href');
    expect(bare).toContain('font-size:18px">H</h2></div>');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S20 (qaEmail.ts:15): escapeHtml must escape markup', () => {
    expect(qaEmail.escapeHtml('<img src=x onerror=alert(1)> & "q"')).toBe('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;q&quot;');
  });

  it('pins today (S20): escapeHtml returns its input unchanged, so a bug title injects HTML', () => {
    expect(qaEmail.escapeHtml('<b>x</b> & "y"')).toBe('<b>x</b> & "y"');
    expect(qaEmail.escapeHtml(null)).toBe('');
    expect(qaEmail.buildQaEmailHtml({ heading: '<script>x</script>', rows: [] })).toContain('<script>x</script>');
  });
});

describe('regressionImport parsers', () => {
  it('normalizeStatus / suiteNameFromFile', () => {
    expect(['passed', 'failed', 'skipped', 'interrupted', 'timedOut', 'flaky', 'PASSED', 'pending', ''].map(ri.normalizeStatus))
      .toEqual(['passed', 'failed', 'skipped', 'interrupted', 'timedout', 'flaky', 'passed', 'skipped', 'skipped']);
    expect(ri.suiteNameFromFile('tests/e2e/quote.e2e.js')).toBe('quote');
    expect(ri.suiteNameFromFile('a/b.spec.js')).toBe('b');
    expect(ri.suiteNameFromFile('tests/commissionRule.test.js')).toBe('commissionRule');
    expect(ri.suiteNameFromFile('x.js')).toBe('x');
    expect(ri.suiteNameFromFile('')).toBe('suite');
    expect(ri.pageItems({ items: [1] })).toEqual([1]);
  });

  it('buildPlaywrightRows walks nested suites, keeps the last retry and the first error line', () => {
    const report = {
      stats: { startTime: '2026-11-20T10:00:00.000Z' },
      config: { projects: [{ name: 'firefox' }] },
      suites: [{
        title: 'quote.e2e.js', file: 'tests/e2e/quote.e2e.js',
        specs: [{ title: 'top level', tests: [{ results: [{ status: 'passed', duration: 12, retry: 0 }] }] }],
        suites: [{
          title: 'Quote builder',
          specs: [
            { title: 'adds a line', tests: [{ results: [{ status: 'failed', retry: 0 }, { status: 'passed', duration: 50, retry: 1 }] }] },
            { title: 'saves', tests: [{ results: [{ status: 'timedOut', duration: 30000, retry: 0, error: { message: 'Timeout 30000ms\nstack...' } }] }] },
            { title: '', tests: [{ status: 'skipped', results: [] }] },
          ],
        }],
      }],
    };
    const rows = ri.buildPlaywrightRows(report);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual({ source: 'Playwright', suite_name: 'quote', spec_file: 'tests/e2e/quote.e2e.js', test_name: 'top level', status: 'passed',
      duration_ms: 12, retries: 0, project: 'firefox', run_at: '2026-11-20T10:00:00.000Z', error_message: '' });
    expect(rows[1]).toMatchObject({ test_name: 'Quote builder › adds a line', status: 'passed', retries: 1, duration_ms: 50 });
    expect(rows[2]).toMatchObject({ status: 'timedout', error_message: 'Timeout 30000ms' });
    expect(rows[3]).toMatchObject({ test_name: 'Quote builder › Untitled test', status: 'skipped', duration_ms: 0 });
    expect(ri.buildPlaywrightRows(null)).toEqual([]);
    expect(ri.buildPlaywrightRows([])).toEqual([]);
    expect(ri.buildPlaywrightRows({ suites: [{ specs: [{ title: 't', tests: [] }] }] })[0]).toMatchObject({ project: 'chromium', suite_name: 'suite' });
  });

  it('buildVitestRows: repo-relative spec files, ancestor titles, failed suites without assertions', () => {
    const report = {
      startTime: Date.parse('2026-11-20T11:00:00.000Z'),
      testResults: [
        { name: '/home/runner/work/app/tests/commissionRule.test.js', status: 'passed', duration: 10.6,
          assertionResults: [
            { ancestorTitles: ['commission', 'split'], title: '50/50', status: 'passed', duration: 1.4 },
            { ancestorTitles: [], title: 'rounds', status: 'failed', failureMessages: ['expected 1 to be 2\n at x'] },
            { title: '', fullName: 'full name only', status: 'pending' },
          ] },
        { name: '/home/runner/work/app/tests/broken.test.js', status: 'failed', duration: 3, assertionResults: [], failureMessages: ['SyntaxError: x\nmore'] },
        { name: 'C:\\w\\tests\\win.test.js', status: 'skipped' },
      ],
    };
    const rows = ri.buildVitestRows(report);
    expect(rows.map((r) => [r.spec_file, r.test_name, r.status])).toEqual([
      ['tests/commissionRule.test.js', 'commission › split › 50/50', 'passed'],
      ['tests/commissionRule.test.js', 'rounds', 'failed'],
      ['tests/commissionRule.test.js', 'full name only', 'skipped'],
      ['tests/broken.test.js', 'broken (suite)', 'failed'],
      ['C:\\w\\tests\\win.test.js', 'C:\\w\\tests\\win (suite)', 'skipped'],
    ]);
    expect(rows[0]).toMatchObject({ duration_ms: 1, run_at: '2026-11-20T11:00:00.000Z', project: 'node' });
    expect(rows[1].error_message).toBe('expected 1 to be 2');
    expect(rows[3].error_message).toBe('SyntaxError: x');
    expect(ri.buildVitestRows('nope')).toEqual([]);
  });

  it('loadCaseMap + linkRows link spec files to automated test cases (case-insensitive)', async () => {
    const base44 = setup({ QATestCase: [
      { id: 'c1', test_type: 'Automated', automation_spec: 'Tests/CommissionRule.test.js ' },
      { id: 'c2', test_type: 'Manual', automation_spec: 'tests/x.test.js' },
    ] });
    const map = await ri.loadCaseMap(base44.asServiceRole.entities);
    expect([...map.entries()]).toEqual([['tests/commissionrule.test.js', 'c1']]);
    const rows = ri.linkRows([{ spec_file: 'tests/commissionRule.test.js' }, { spec_file: 'tests/other.test.js' }, {}], map);
    expect(rows.map((r) => r.linked_test_case_id)).toEqual(['c1', '', '']);
    const broken = { QATestCase: { filter: async () => { throw new Error('x'); } } };
    expect((await ri.loadCaseMap(broken)).size).toBe(0);
  });
});

describe('latestCommit', () => {
  it('reads the newest commit on the branch through the GitHub connector', async () => {
    const base44 = setup({}, [{ match: /api\.github\.com/, respond: () => ({ json: githubCommit }) }]);
    expect(await latestCommit(base44, 'org/app', 'release/1.2')).toEqual({
      full_sha: SHA, short_sha: 'abcdef1', message: 'Fix tax', author: 'Dev One', date: '2026-11-20T10:00:00Z', url: 'https://github.test/c/abcdef1',
    });
    const [call] = env.fetch.calls(/api\.github\.com/);
    expect(call.url).toBe('https://api.github.com/repos/org/app/commits?sha=release%2F1.2&per_page=1');
    expect(call.headers.authorization).toBe('Bearer gh-token');
  });

  it('rejects a bad repo, reports HTTP failures, and returns null for an empty branch', async () => {
    const base44 = setup({}, [{ match: /api\.github\.com/, respond: () => ({ json: [] }) }]);
    await expect(latestCommit(base44, 'noslash', 'main')).rejects.toThrow('The release repo must look like owner/name.');
    expect(await latestCommit(base44, 'org/app')).toBeNull();
    env.fetch.on(/api\.github\.com/, () => ({ status: 404, json: {} }));
    await expect(latestCommit(base44, 'org/app', 'main')).rejects.toThrow('GitHub commit lookup failed (404).');
    env.fetch.on(/api\.github\.com/, () => ({ json: [{ sha: 'x', author: { login: 'octo' } }] }));
    expect(await latestCommit(base44, 'org/app', 'main')).toMatchObject({ author: 'octo', message: '', date: '' });
  });
});

// ------------------------------------------------------------------ evaluation
function facts(overrides = {}) {
  const passedCase = (id, priority = 'Medium') => ({ test_id: id, title: id, module: 'Quotes', priority, result: 'Passed' });
  const tests = overrides.tests || [passedCase('T1', 'Critical'), ...Array.from({ length: 19 }, (_, i) => passedCase('T' + (i + 2)))];
  const by = (r) => tests.filter((t) => t.result === r);
  const reg = (extra = {}) => ({ batch_id: 'b', run_at: '2026-11-20', total: 10, passed: 10, not_passed: 0, failed: 0, skipped: 0, commit_sha: SHA, commit_short: 'abcdef1', workflow_run_url: 'u', ...extra });
  return {
    version: '1.2', tests, passed: by('Passed'), failed: by('Failed'), blocked: by('Blocked'), skipped: by('Skipped'), notRun: by('Not run'),
    critical: tests.filter((t) => t.priority === 'Critical'),
    openCritical: [], openHigh: [], openLower: [], protectedBugs: [], protectedLower: [],
    regression: { playwright: reg(), vitest: reg() }, integrity: null, materialRefs: null,
    commit: { full_sha: SHA, short_sha: 'abcdef1', message: 'Fix', author: 'a', date: 'd', url: 'u' }, commitError: '', warnings: [],
    ...overrides,
  };
}
const release = { id: 'rel1', version: '1.2', branch: 'main', affected_workflows: [{ name: 'Quote send', retested: true }] };
const crit = (res, key) => res.criteria.find((c) => c.key === key);

describe('evaluateRelease and statusFor', () => {
  it('constants', () => {
    expect(PASS_RATE_FLOOR).toBe(95);
    expect(PROTECTED_MODULES).toContain('Finance');
    expect(OPEN_BUG_STATUSES).toContain('Reopened');
  });

  it('a clean release is Ready for Release', () => {
    const res = evaluateRelease(facts(), release, []);
    expect(res.blocking_reasons).toEqual([]);
    expect(res.warnings).toEqual([]);
    expect(statusFor(res.criteria, res.warnings)).toBe('Ready for Release');
    expect(res.counts).toMatchObject({ test_total: 20, pass_rate: 100, critical_total: 1, critical_passed: 1, workflows_retested: 1, commit_short: 'abcdef1' });
  });

  it('pass rate 19/20 = 95.0% passes the floor; 18/20 = 90% blocks; the failing case is listed', () => {
    const one = facts();
    one.tests[19] = { ...one.tests[19], result: 'Failed' };
    const f1 = facts({ tests: one.tests });
    const r1 = evaluateRelease(f1, release, []);
    expect(crit(r1, 'pass_rate')).toMatchObject({ satisfied: true, detail: '95% passed across 20 case(s)' });
    expect(r1.warnings).toEqual(['1 test case(s) failing: T20']);
    expect(statusFor(r1.criteria, r1.warnings)).toBe('At Risk');

    one.tests[18] = { ...one.tests[18], result: 'Failed' };
    const r2 = evaluateRelease(facts({ tests: one.tests }), release, []);
    expect(crit(r2, 'pass_rate')).toMatchObject({ satisfied: false, detail: '90% passed across 20 case(s)' });
    expect(statusFor(r2.criteria, r2.warnings)).toBe('Blocked');
  });

  it('pass rate rounds to one decimal: 2/3 = 66.7%', () => {
    const tests = [{ test_id: 'a', result: 'Passed' }, { test_id: 'b', result: 'Passed' }, { test_id: 'c', result: 'Skipped' }];
    expect(evaluateRelease(facts({ tests }), release, []).counts.pass_rate).toBe(66.7);
  });

  it('no test cases: pass-rate gate fails and the critical gate explains', () => {
    const res = evaluateRelease(facts({ tests: [] }), { ...release, affected_workflows: [] }, []);
    expect(crit(res, 'pass_rate')).toMatchObject({ satisfied: false, detail: 'No test cases are recorded for this release' });
    expect(crit(res, 'critical_tests')).toMatchObject({ satisfied: true, detail: 'No critical-priority test cases are recorded for this release' });
    expect(crit(res, 'workflows_retested').detail).toBe('No affected workflows recorded for this release');
    expect(res.warnings).toEqual(expect.arrayContaining(['No affected workflows are recorded for this release', 'No critical-priority test cases are recorded for this release']));
  });

  it('a critical case Not Run blocks two gates', () => {
    const f = facts();
    f.tests[0] = { ...f.tests[0], result: 'Not run' };
    const res = evaluateRelease(facts({ tests: f.tests }), release, []);
    expect(crit(res, 'critical_tests')).toMatchObject({ satisfied: false, detail: '1 of 1 critical case(s) not passing: T1' });
    expect(crit(res, 'required_tests_run')).toMatchObject({ satisfied: false, detail: '1 not run (T1) · 0 blocked' });
  });

  it('High bugs block unless waived; a waiver leaves the release At Risk', () => {
    const high = [{ id: 'b1', bug_id: 'QA-1', severity: 'High' }, { id: 'b2', title: 'Untitled', severity: 'High' }];
    const blocked = evaluateRelease(facts({ openHigh: high }), release, ['b1']);
    expect(crit(blocked, 'high_bugs')).toMatchObject({ satisfied: false, detail: '1 open and unwaived: Untitled' });
    const waived = evaluateRelease(facts({ openHigh: high }), release, ['b1', 'b2']);
    expect(crit(waived, 'high_bugs')).toMatchObject({ satisfied: true, detail: '2 waived by the IT Manager: QA-1, Untitled' });
    expect(waived.warnings).toContain('2 unresolved High bug(s) shipped under an IT Manager exception');
    expect(statusFor(waived.criteria, waived.warnings)).toBe('At Risk');
  });

  it('critical bug labels are truncated after 4 with "+N more"', () => {
    const bugs = Array.from({ length: 6 }, (_, i) => ({ id: 'c' + i, bug_id: 'QA-' + i, severity: 'Critical' }));
    expect(crit(evaluateRelease(facts({ openCritical: bugs }), release, []), 'critical_bugs').detail).toBe('6 open: QA-0, QA-1, QA-2, QA-3 +2 more');
  });

  it('regression: missing import, a not-passing test, and stale-commit warnings', () => {
    const empty = { total: 0, passed: 0, not_passed: 0, commit_sha: '' };
    const r1 = evaluateRelease(facts({ regression: { playwright: empty, vitest: { ...empty, total: 5, passed: 4, not_passed: 1, commit_sha: '' } } }), release, []);
    expect(crit(r1, 'playwright_regression')).toMatchObject({ satisfied: false, detail: 'No Playwright run has been imported for this release’s commit' });
    expect(crit(r1, 'vitest_regression')).toMatchObject({ satisfied: false, detail: '4 of 5 Vitest test(s) passed — 1 not passing (no commit linked)' });
    const old = 'fffffff000';
    const reg = { total: 3, passed: 3, not_passed: 0, commit_sha: old };
    const r2 = evaluateRelease(facts({ regression: { playwright: reg, vitest: reg } }), release, []);
    expect(crit(r2, 'playwright_regression').detail).toBe('3 of 3 Playwright test(s) passed (commit fffffff)');
    expect(r2.warnings).toEqual([
      'Playwright results are from commit fffffff, older than the release commit abcdef1',
      'Vitest results are from commit fffffff, older than the release commit abcdef1',
    ]);
  });

  it('workflows not retested and protected-module / integrity issues block', () => {
    const rel = { ...release, affected_workflows: [{ name: 'Sign contract', retested: false }, { name: 'Pay', retested: 'yes' }] };
    const res = evaluateRelease(facts({
      protectedBugs: [{ id: 'p', bug_id: 'QA-9' }], protectedLower: [{ id: 'l' }], openLower: [{ id: 'l' }],
      integrity: { broken_active: 2, at: '2026-11-19T08:00:00Z' }, materialRefs: { active_critical: 1 },
    }), rel, []);
    expect(crit(res, 'workflows_retested')).toMatchObject({ satisfied: false, detail: '2 of 2 not retested: Sign contract, Pay' });
    expect(crit(res, 'protected_issues').detail).toBe(
      '1 open Critical/High issue(s) in Users & Roles, Settings, Finance, Contracts, Reporting: QA-9 · 3 unresolved data-integrity reference(s) — latest investigation 2026-11-19',
    );
    expect(res.counts).toMatchObject({ integrity_open: 3, protected_open: 1, open_lower: 1 });
    expect(res.warnings).toEqual(expect.arrayContaining(['1 unresolved Medium/Low bug(s)', '1 lower-severity issue(s) open in Users & Roles, Settings, Finance, Contracts, Reporting']));
  });

  it('skipped cases warn; duplicate warnings are collapsed', () => {
    const f = facts();
    f.tests[5] = { ...f.tests[5], result: 'Skipped' };
    const res = evaluateRelease(facts({ tests: f.tests, warnings: ['dup', 'dup', ''] }), release, []);
    expect(res.warnings).toEqual(['dup', '1 test case(s) skipped']);
  });
});

describe('collectReleaseFacts (fake QA data)', () => {
  it('scopes cases/runs/bugs/regression to the release and its commit', async () => {
    const base44 = setup({
      QATestRun: [
        { test_case_id: 'c1', release: '1.2', result: 'Failed', executed_at: '2026-11-18T10:00:00Z' },
        { test_case_id: 'c1', release: '1.2', result: 'Passed', executed_at: '2026-11-19T10:00:00Z', executed_by_name: 'QA Person' },
        { test_case_id: '', release: '1.2', result: 'Passed', executed_at: '2026-11-19T11:00:00Z' },
      ],
      QABug: [
        { id: 'b1', status: 'Open', severity: 'Critical', release: '1.2', module: 'Finance' },
        { id: 'b2', status: 'Open', severity: 'High', release: '', module: 'Quotes' },
        { id: 'b3', status: 'Open', severity: 'Low', release: '1.1' },
        { id: 'b4', status: 'Closed', severity: 'Critical', release: '1.2' },
        { id: 'b5', status: 'Triaged', severity: 'Medium', module: 'Contracts' },
        { id: 'b6', status: 'Open', severity: 'High', is_deleted: true },
      ],
      QARegressionResult: [
        { batch_id: 'pw-new', source: 'Playwright', commit_sha: SHA, run_at: '2026-11-20T12:00:00Z', status: 'passed' },
        { batch_id: 'pw-new', source: 'Playwright', commit_sha: SHA, run_at: '2026-11-20T12:00:00Z', status: 'failed' },
        { batch_id: 'pw-old', source: 'Playwright', commit_sha: 'old', run_at: '2026-11-21T12:00:00Z', status: 'passed' },
        { batch_id: 'vt-manual', source: 'Vitest', release: '1.2', run_at: '2026-11-19T12:00:00Z', status: 'skipped' },
      ],
      DataIntegrityInvestigation: [{ investigated_at: '2026-11-19', broken_active_total: '4', status: 'partial' }],
      MaterialLineItemRefInvestigation: [{ investigated_at: '2026-11-18', active_critical_count: 2 }],
    }, [{ match: /api\.github\.com/, respond: () => ({ json: githubCommit }) }]);
    const shared = { commits: new Map(), casesRead: { complete: false, items: [
      { id: 'c1', test_id: 'T1', release: '1.2', priority: 'Critical' }, { id: 'c2', test_id: 'T2', release: '' }, { id: 'c3', release: '1.1' },
    ] } };
    const f = await collectReleaseFacts(base44, { version: ' 1.2 ', repo: 'org/app' }, shared);
    expect(f.version).toBe('1.2');
    expect(f.tests.map((t) => [t.test_id, t.result, t.priority])).toEqual([['T1', 'Passed', 'Critical'], ['T2', 'Not run', 'Medium']]);
    expect(f.tests[0].executed_by_name).toBe('QA Person');
    expect(f.openCritical.map((b) => b.id)).toEqual(['b1']);
    expect(f.openHigh.map((b) => b.id)).toEqual(['b2']);
    expect(f.openLower.map((b) => b.id)).toEqual(['b5']);
    expect(f.protectedBugs.map((b) => b.id)).toEqual(['b1']);
    expect(f.protectedLower.map((b) => b.id)).toEqual(['b5']);
    expect(f.regression.playwright).toMatchObject({ batch_id: 'pw-new', total: 2, passed: 1, not_passed: 1, failed: 1 });
    expect(f.regression.vitest).toMatchObject({ batch_id: 'vt-manual', total: 1, passed: 0, skipped: 1, commit_sha: '' });
    expect(f.integrity).toEqual({ at: '2026-11-19', broken_active: 4, incomplete: true });
    expect(f.materialRefs).toEqual({ at: '2026-11-18', active_critical: 2 });
    expect(f.warnings).toEqual(['The test case list was longer than one read, so some cases may be missing.']);
    expect(shared.commits.get('org/app#main').short_sha).toBe('abcdef1');

    // Second release on the same branch reuses the cached commit (one GitHub call total).
    await collectReleaseFacts(base44, { version: '1.3', repo: 'org/app' }, shared);
    expect(env.fetch.calls(/api\.github\.com/)).toHaveLength(1);
  });

  it('a GitHub failure is a warning, and empty regression data is reported as empty', async () => {
    const base44 = setup({}, [{ match: /api\.github\.com/, respond: () => ({ status: 500, json: {} }) }]);
    const f = await collectReleaseFacts(base44, { version: '2.0', repo: 'org/app' }, { casesRead: { complete: true, items: [] } });
    expect(f.commit).toBeNull();
    expect(f.commitError).toBe('GitHub commit lookup failed (500).');
    expect(f.warnings).toEqual(['The linked GitHub commit could not be read: GitHub commit lookup failed (500).']);
    expect(f.regression.playwright).toMatchObject({ total: 0, batch_id: '' });
    expect(f.integrity).toBeNull();
  });
});

describe('applyEvaluation', () => {
  it('links the commit, records status change and keeps a valid approval', async () => {
    const base44 = setup({ QARelease: [{ id: 'rel1', version: '1.2' }] });
    const updated = await applyEvaluation(base44, { ...release, status: 'Draft', approved: true, approved_commit_sha: SHA }, {}, { email: 'qa@example.test', name: 'QA' }, facts());
    expect(updated).toMatchObject({ status: 'Ready for Release', commit_sha: SHA, commit_short: 'abcdef1', evaluated_by_name: 'QA' });
    expect(updated.activity.map((a) => a.action)).toEqual(['Commit linked', 'Gate status Ready for Release']);
    expect(updated.activity[0].detail).toBe('abcdef1 on main — Fix');
  });

  it('invalidates an approval when the branch moved', async () => {
    const base44 = setup({ QARelease: [{ id: 'rel1' }] });
    const updated = await applyEvaluation(base44, { ...release, status: 'Ready for Release', approved: true, approved_commit_sha: 'old', commit_sha: 'old' }, {}, null, facts());
    expect(updated.approved).toBe(false);
    expect(updated.approval_invalidated_reason).toBe('Approval invalidated — the code changed after approval (main moved to abcdef1). A fresh IT Manager approval is required.');
    expect(updated.status).toBe('At Risk');
    expect(updated.activity.map((a) => a.action)).toEqual(['Commit changed', 'Approval invalidated', 'Gate status At Risk']);
  });

  it('invalidates an approval when criteria stop being met', async () => {
    const base44 = setup({ QARelease: [{ id: 'rel1' }] });
    const updated = await applyEvaluation(base44, { ...release, status: 'Ready for Release', approved: true, approved_commit_sha: SHA, commit_sha: SHA },
      {}, null, facts({ openCritical: [{ id: 'x', bug_id: 'QA-1' }] }));
    expect(updated.approved).toBe(false);
    expect(updated.approval_invalidated_reason).toMatch(/the criteria stopped being met: Zero unresolved Critical bugs/);
    expect(updated.status).toBe('Blocked');
  });

  it('CURRENT BEHAVIOUR: with GitHub unreachable a failing release keeps approved:true while Blocked', async () => {
    const base44 = setup({ QARelease: [{ id: 'rel1', approved: true }] });
    const updated = await applyEvaluation(base44, { ...release, status: 'Ready for Release', approved: true, approved_commit_sha: SHA },
      {}, null, facts({ commit: null, openCritical: [{ id: 'x' }] }));
    expect(updated.status).toBe('Blocked');
    expect(updated.approved).toBe(true);
  });

  it('activity is capped at the most recent 250 entries; falls back to the merged record when update returns nothing', async () => {
    const activity = Array.from({ length: 260 }, (_, i) => ({ action: 'old' + i }));
    const base44 = { asServiceRole: { entities: { QARelease: { update: async () => null } } } };
    const out = await applyEvaluation(base44, { ...release, status: 'Draft', activity }, {}, null, facts());
    expect(out.activity).toHaveLength(250);
    expect(out.activity.at(-1).action).toBe('Gate status Ready for Release');
    expect(out.activity[0].action).toBe('old12');
  });
});
