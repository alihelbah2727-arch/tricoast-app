import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

const TEST_STATUSES = ['Draft', 'Ready', 'In Progress', 'Passed', 'Failed', 'Blocked', 'Skipped'];
const BUG_STATUSES = ['Open', 'Triaged', 'In Progress', 'Ready for Retest', 'Resolved', 'Closed', 'Reopened', 'Blocked'];
const SEVERITIES = ['Critical', 'High', 'Medium', 'Low'];
const OPEN_STATUSES = ['Open', 'Triaged', 'In Progress', 'Ready for Retest', 'Reopened', 'Blocked'];
const TREND_DAYS = 30;

function rate(passed, total) {
  return total ? Math.round((passed / total) * 1000) / 10 : 0;
}

function dayKey(value) {
  return new Date(value).toISOString().slice(0, 10);
}

function pageItems(result) {
  if (Array.isArray(result)) return result;
  if (result && Array.isArray(result.items)) return result.items;
  return [];
}

/**
 * Every counter, trend point and activity row the QA Overview and Reporting
 * tabs need, computed server-side in one call so the browser never has to pull
 * QA records just to add them up.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const svc = base44.asServiceRole.entities;
    const warnings = [];
    const notDeleted = { is_deleted: { $ne: true } };

    const counters = [];
    const add = (key, fn) => counters.push({ key, fn });

    TEST_STATUSES.forEach((status) => add('test_' + status, () => svc.QATestCase.count({ status, archived: { $ne: true } })));
    add('test_total', () => svc.QATestCase.count({ archived: { $ne: true } }));

    BUG_STATUSES.forEach((status) => add('bugstatus_' + status, () => svc.QABug.count({ status, ...notDeleted })));
    add('bug_total', () => svc.QABug.count(notDeleted));
    SEVERITIES.forEach((sev) => add('sev_' + sev, () => svc.QABug.count({ severity: sev, status: { $in: OPEN_STATUSES }, ...notDeleted })));
    add('bug_staging', () => svc.QABug.count({ environment: 'Staging', status: { $in: OPEN_STATUSES }, ...notDeleted }));
    add('bug_production', () => svc.QABug.count({ environment: 'Production', status: { $in: OPEN_STATUSES }, ...notDeleted }));
    add('bug_reopened_total', () => svc.QABug.count({ reopened_count: { $gt: 0 }, ...notDeleted }));
    add('bug_new_regression', () => svc.QABug.count({ is_automation_bug: true, status: 'Open', ...notDeleted }));
    add('bug_automation_open', () => svc.QABug.count({ is_automation_bug: true, status: { $in: OPEN_STATUSES }, ...notDeleted }));

    const counts = {};
    for (let i = 0; i < counters.length; i += 6) {
      const slice = counters.slice(i, i + 6);
      const settled = await Promise.all(
        slice.map(async (task) => {
          try {
            return await task.fn();
          } catch (error) {
            warnings.push(task.key + ': ' + (error && error.message ? error.message : 'count failed'));
            return 0;
          }
        })
      );
      slice.forEach((task, index) => {
        counts[task.key] = settled[index] || 0;
      });
    }

    const recentPages = await Promise.allSettled([
      svc.QABug.filter({}, { sort: '-created_date', limit: 300 }),
      svc.QATestRun.filter({}, { sort: '-created_date', limit: 300 }),
      svc.QARegressionResult.filter({}, { sort: '-created_date', limit: 1 }),
      svc.QARelease.filter({}, { sort: '-updated_date', limit: 6 }),
    ]);

    const recentBugs = recentPages[0].status === 'fulfilled' ? pageItems(recentPages[0].value) : [];
    const recentRuns = recentPages[1].status === 'fulfilled' ? pageItems(recentPages[1].value) : [];
    const latestRegRow = (recentPages[2].status === 'fulfilled' ? pageItems(recentPages[2].value) : [])[0] || null;
    const recentReleases = recentPages[3].status === 'fulfilled' ? pageItems(recentPages[3].value) : [];

    // Separate Playwright and Vitest summaries: the newest batch per source,
    // counted server-side so a 236-row Vitest suite is accurate without loading
    // every row into the browser.
    const regressionFor = async (source) => {
      const newest = pageItems(await svc.QARegressionResult.filter({ source }, { sort: '-run_at', limit: 1 }))[0] || null;
      if (!newest || !newest.batch_id) {
        return {
          batch_id: '', run_at: '', total: 0, passed: 0, failed: 0, skipped: 0, pass_rate: 0, source,
          commit_sha: '', commit_short: '', workflow_run_id: '', workflow_run_url: '', workflow_name: '',
        };
      }
      const settled = await Promise.all([
        svc.QARegressionResult.count({ batch_id: newest.batch_id }).catch(() => 0),
        svc.QARegressionResult.count({ batch_id: newest.batch_id, status: 'passed' }).catch(() => 0),
        svc.QARegressionResult.count({ batch_id: newest.batch_id, status: 'failed' }).catch(() => 0),
        svc.QARegressionResult.count({ batch_id: newest.batch_id, status: 'skipped' }).catch(() => 0),
      ]);
      return {
        batch_id: newest.batch_id,
        run_at: newest.run_at || newest.created_date || '',
        total: settled[0] || 0,
        passed: settled[1] || 0,
        failed: settled[2] || 0,
        skipped: settled[3] || 0,
        pass_rate: rate(settled[1] || 0, settled[0] || 0),
        source,
        commit_sha: newest.commit_sha || '',
        commit_short: newest.commit_short || '',
        workflow_run_id: newest.workflow_run_id || '',
        workflow_run_url: newest.workflow_run_url || '',
        workflow_name: newest.workflow_name || '',
      };
    };
    const regression = {
      playwright: await regressionFor('Playwright'),
      vitest: await regressionFor('Vitest'),
    };

    const trend = [];
    const bugByDay = new Map();
    recentBugs.forEach((bug) => {
      if (!bug.created_date) return;
      const key = dayKey(bug.created_date);
      const row = bugByDay.get(key) || { count: 0, critical: 0 };
      row.count += 1;
      if (bug.severity === 'Critical') row.critical += 1;
      bugByDay.set(key, row);
    });
    const now = Date.now();
    for (let i = TREND_DAYS - 1; i >= 0; i -= 1) {
      const key = dayKey(new Date(now - i * 86400000));
      const row = bugByDay.get(key) || { count: 0, critical: 0 };
      trend.push({ date: key, count: row.count, critical: row.critical });
    }

    const testerMap = new Map();
    const touchTester = (email, name) => {
      const key = String(email || '').trim().toLowerCase() || 'unknown';
      if (!testerMap.has(key)) {
        testerMap.set(key, {
          email: email || '',
          name: name || email || 'Unknown',
          test_runs: 0,
          passed: 0,
          failed: 0,
          bugs_reported: 0,
        });
      }
      return testerMap.get(key);
    };
    recentRuns.forEach((run) => {
      const row = touchTester(run.executed_by_email, run.executed_by_name);
      row.test_runs += 1;
      if (run.result === 'Passed') row.passed += 1;
      if (run.result === 'Failed') row.failed += 1;
    });
    recentBugs.forEach((bug) => {
      const row = touchTester(bug.reported_by_email, bug.reported_by_name);
      row.bugs_reported += 1;
    });
    const testerActivity = Array.from(testerMap.values())
      .sort((a, b) => b.test_runs + b.bugs_reported - (a.test_runs + a.bugs_reported))
      .slice(0, 12);

    const manual = {
      total: recentRuns.length,
      passed: recentRuns.filter((run) => run.result === 'Passed').length,
      failed: recentRuns.filter((run) => run.result === 'Failed').length,
      blocked: recentRuns.filter((run) => run.result === 'Blocked').length,
      last_run_at: recentRuns[0] ? recentRuns[0].executed_at || recentRuns[0].created_date || '' : '',
    };
    manual.pass_rate = rate(manual.passed, manual.total);

    const openBugCount = OPEN_STATUSES.reduce((sum, status) => sum + (counts['bugstatus_' + status] || 0), 0);

    return Response.json({
      generated_at: new Date().toISOString(),
      tests: {
        total: counts.test_total,
        passed: counts['test_Passed'],
        failed: counts['test_Failed'],
        blocked: counts['test_Blocked'],
        skipped: counts['test_Skipped'],
        draft: counts['test_Draft'],
        ready: counts['test_Ready'],
        in_progress: counts['test_In Progress'],
        pass_rate: rate(counts['test_Passed'], counts.test_total),
      },
      bugs: {
        total: counts.bug_total,
        open: openBugCount,
        critical: counts.sev_Critical,
        high: counts.sev_High,
        medium: counts.sev_Medium,
        low: counts.sev_Low,
        reopened: counts.bugstatus_Reopened,
        reopened_ever: counts.bug_reopened_total,
        new_regressions: counts.bug_new_regression,
        automation_open: counts.bug_automation_open,
        ready_for_retest: counts['bugstatus_Ready for Retest'],
        in_progress: counts['bugstatus_In Progress'],
        triaged: counts.bugstatus_Triaged,
        resolved: counts.bugstatus_Resolved,
        closed: counts.bugstatus_Closed,
        blocked: counts.bugstatus_Blocked,
        staging: counts.bug_staging,
        production: counts.bug_production,
      },
      regression,
      manual,
      regression_by_commit: recentReleases.map((rel) => ({
        id: rel.id,
        version: rel.version,
        status: rel.status,
        commit_short: rel.commit_short || (rel.counts && rel.counts.commit_short) || '',
        commit_url: rel.commit_url || '',
        evaluated_at: rel.evaluated_at || '',
        playwright: {
          passed: (rel.counts && rel.counts.regression_passed) || 0,
          total: (rel.counts && rel.counts.regression_total) || 0,
          run_url: (rel.counts && rel.counts.regression_run_url) || '',
        },
        vitest: {
          passed: (rel.counts && rel.counts.vitest_passed) || 0,
          total: (rel.counts && rel.counts.vitest_total) || 0,
          run_url: (rel.counts && rel.counts.vitest_run_url) || '',
        },
        open_critical: (rel.counts && rel.counts.open_critical) || 0,
        open_high: (rel.counts && rel.counts.open_high) || 0,
        critical_unverified: (rel.counts && rel.counts.critical_unverified) || 0,
      })),
      bug_trend: trend,
      tester_activity: testerActivity,
      open_bug_list: recentBugs
        .filter((bug) => OPEN_STATUSES.indexOf(bug.status) !== -1)
        .slice(0, 8)
        .map((bug) => ({
          id: bug.id,
          bug_id: bug.bug_id,
          title: bug.title,
          severity: bug.severity,
          status: bug.status,
          module: bug.module,
          environment: bug.environment,
          created_date: bug.created_date,
          reported_by_name: bug.reported_by_name,
          source: bug.source,
          is_automation_bug: bug.is_automation_bug,
          last_failure_workflow_run_url: bug.last_failure_workflow_run_url,
          last_failure_commit_short: bug.last_failure_commit_short,
        })),
      warnings,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}