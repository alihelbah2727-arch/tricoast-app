// The TriCoast OS QA Release Gate: gathers the QA facts for one release,
// evaluates every gating criterion against them, and records the result on the
// QARelease record. Both release functions use this one copy, so the UI, the
// approval check and the audit trail can never disagree.

import { fetchAll, pageItems } from './qaAccess.ts';

export const OPEN_BUG_STATUSES = ['Open', 'Triaged', 'In Progress', 'Ready for Retest', 'Reopened', 'Blocked'];
export const PROTECTED_MODULES = ['Users & Roles', 'Settings', 'Finance', 'Contracts', 'Reporting'];
export const PASS_RATE_FLOOR = 95;
const REGRESSION_SOURCE = 'Playwright';
const GITHUB_API = 'https://api.github.com';
const ACTIVITY_CAP = 250;

function rate(passed, total) {
  return total ? Math.round((passed / total) * 1000) / 10 : 0;
}

function shortSha(sha) {
  return String(sha || '').slice(0, 7);
}

/** A record counts for this release when it carries the release or no release at all. */
function matchesRelease(value, version) {
  const text = String(value == null ? '' : value).trim();
  return text === '' || text === version;
}

function bugRef(bug) {
  return bug.bug_id || bug.title || 'bug';
}

/** The latest commit on the release's branch, read through the GitHub connector. */
export async function latestCommit(base44, repo, branch) {
  const parts = String(repo || '').split('/');
  const owner = (parts[0] || '').trim();
  const name = (parts[1] || '').trim();
  if (!owner || !name) throw new Error('The release repo must look like owner/name.');
  const { accessToken } = await base44.asServiceRole.connectors.getConnection('github');
  const url = GITHUB_API + '/repos/' + owner + '/' + name + '/commits?sha=' + encodeURIComponent(branch || 'main') + '&per_page=1';
  const res = await fetch(url, {
    headers: {
      Authorization: 'Bearer ' + accessToken,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'tricoast-os-base44',
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error('GitHub commit lookup failed (' + res.status + ').');
  const rows = await res.json();
  const first = Array.isArray(rows) ? rows[0] : null;
  if (!first) return null;
  const commitInfo = first.commit || {};
  return {
    full_sha: first.sha || '',
    short_sha: shortSha(first.sha),
    message: String(commitInfo.message || '').split('\n')[0],
    author: (commitInfo.author && commitInfo.author.name) || (first.author && first.author.login) || '',
    date: (commitInfo.author && commitInfo.author.date) || '',
    url: first.html_url || '',
  };
}

/**
 * Everything the criteria need for one release. `shared` carries the test-case
 * read and the commit cache so gating several releases costs one read and one
 * GitHub call per branch, not one per release.
 */
export async function collectReleaseFacts(base44, release, shared) {
  const svc = base44.asServiceRole.entities;
  const version = String(release.version || '').trim();
  const warnings = [];

  // Test cases in scope — archived cases are out of scope.
  const casesRead = shared.casesRead;
  if (!casesRead.complete) warnings.push('The test case list was longer than one read, so some cases may be missing.');
  const cases = casesRead.items.filter((row) => matchesRelease(row.release, version));

  // The newest run of each case for this release decides that case's result.
  const runRead = await fetchAll(svc.QATestRun, { release: version }, '-executed_at', 200, 5);
  if (!runRead.complete) warnings.push('The run history for this release was longer than one read, so some case results may be missing.');
  const latestRunByCase = new Map();
  runRead.items.forEach((run) => {
    const key = String(run.test_case_id || '');
    if (!key || latestRunByCase.has(key)) return; // rows arrive newest first
    latestRunByCase.set(key, run);
  });

  const tests = cases.map((row) => {
    const run = latestRunByCase.get(String(row.id)) || null;
    return {
      test_id: row.test_id || '',
      title: row.title || '',
      module: row.module || '',
      priority: row.priority || 'Medium',
      result: run ? String(run.result || 'Not run') : 'Not run',
      executed_at: run ? run.executed_at || run.created_date || '' : '',
      executed_by_name: run ? run.executed_by_name || run.executed_by_email || '' : '',
    };
  });
  const byResult = (value) => tests.filter((row) => row.result === value);

  // Unresolved bugs, scoped to this release or unassigned.
  const bugRead = await fetchAll(svc.QABug, { status: { $in: OPEN_BUG_STATUSES }, is_deleted: { $ne: true } }, '-created_date', 200, 4);
  if (!bugRead.complete) warnings.push('The open bug list was longer than one read, so some bugs may be missing.');
  const openBugs = bugRead.items.filter((bug) => matchesRelease(bug.release, version));
  const openCritical = openBugs.filter((bug) => bug.severity === 'Critical');
  const openHigh = openBugs.filter((bug) => bug.severity === 'High');
  const openLower = openBugs.filter((bug) => bug.severity !== 'Critical' && bug.severity !== 'High');
  const inProtected = (bug) => PROTECTED_MODULES.indexOf(String(bug.module || '')) !== -1;
  const protectedBugs = openBugs.filter((bug) => inProtected(bug) && (bug.severity === 'Critical' || bug.severity === 'High'));
  const protectedLower = openBugs.filter((bug) => inProtected(bug) && bug.severity !== 'Critical' && bug.severity !== 'High');

  // Required Playwright regression: the newest imported batch for this release.
  let regRows = pageItems(await svc.QARegressionResult.filter({ source: REGRESSION_SOURCE, release: version }, { sort: '-run_at', limit: 200 }));
  if (!regRows.length) {
    const anyRows = pageItems(await svc.QARegressionResult.filter({ source: REGRESSION_SOURCE }, { sort: '-run_at', limit: 200 }));
    if (anyRows.length && !String(anyRows[0].release || '').trim()) regRows = anyRows;
  }
  const batchId = regRows.length ? regRows[0].batch_id : '';
  if (batchId) {
    regRows = regRows.filter((row) => String(row.batch_id) === String(batchId));
  }
  const regression = { batch_id: '', run_at: '', release: '', total: 0, passed: 0, not_passed: 0, failed: 0, statuses: {}, partial: false };
  if (batchId) {
    const total = Number(await svc.QARegressionResult.count({ batch_id: batchId })) || regRows.length;
    const statuses = {};
    regRows.forEach((row) => {
      const key = String(row.status || 'unknown');
      statuses[key] = (statuses[key] || 0) + 1;
    });
    const passedRows = regRows.filter((row) => row.status === 'passed').length;
    regression.batch_id = batchId;
    regression.run_at = regRows[0].run_at || regRows[0].created_date || '';
    regression.release = String(regRows[0].release || '').trim();
    regression.total = total;
    regression.passed = passedRows;
    regression.not_passed = Math.max(0, total - passedRows);
    regression.failed = statuses.failed || 0;
    regression.statuses = statuses;
    regression.partial = total > regRows.length;
    if (regression.partial) warnings.push('The Playwright batch was larger than one read, so its counts come from the rows that were read.');
  }

  // Latest data-integrity findings — counts only.
  let integrity = null;
  try {
    const rows = pageItems(await svc.DataIntegrityInvestigation.filter({}, { sort: '-investigated_at', limit: 1 }));
    if (rows.length) {
      integrity = {
        at: rows[0].investigated_at || rows[0].created_date || '',
        broken_active: Number(rows[0].broken_active_total) || 0,
        incomplete: rows[0].status === 'partial',
      };
    }
  } catch (error) {
    warnings.push('The latest data-integrity investigation could not be read.');
  }
  let materialRefs = null;
  try {
    const rows = pageItems(await svc.MaterialLineItemRefInvestigation.filter({}, { sort: '-investigated_at', limit: 1 }));
    if (rows.length) {
      materialRefs = {
        at: rows[0].investigated_at || rows[0].created_date || '',
        active_critical: Number(rows[0].active_critical_count) || 0,
      };
    }
  } catch (error) {
    warnings.push('The latest material reference investigation could not be read.');
  }

  // The commit this release is built from.
  const repo = String(release.repo || '').trim();
  const branch = String(release.branch || 'main').trim() || 'main';
  const cacheKey = repo + '#' + branch;
  let commit = null;
  let commitError = '';
  try {
    if (shared.commits && shared.commits.has(cacheKey)) {
      commit = shared.commits.get(cacheKey);
    } else {
      commit = await latestCommit(base44, repo, branch);
      if (shared.commits) shared.commits.set(cacheKey, commit);
    }
  } catch (error) {
    commitError = error && error.message ? error.message : 'The commit could not be read from GitHub.';
    warnings.push('The linked GitHub commit could not be read: ' + commitError);
  }

  return {
    version,
    tests,
    passed: byResult('Passed'),
    failed: byResult('Failed'),
    blocked: byResult('Blocked'),
    skipped: byResult('Skipped'),
    notRun: byResult('Not run'),
    critical: tests.filter((row) => row.priority === 'Critical'),
    openCritical,
    openHigh,
    openLower,
    protectedBugs,
    protectedLower,
    regression,
    integrity,
    materialRefs,
    commit,
    commitError,
    warnings,
  };
}

/** Evaluate every gating criterion against the facts. */
export function evaluateRelease(facts, release, waivedBugIds) {
  const waived = new Set((waivedBugIds || []).map(String));
  const total = facts.tests.length;
  const passRate = rate(facts.passed.length, total);
  const criticalOpen = facts.critical.filter((row) => row.result !== 'Passed');
  const unwaivedHigh = facts.openHigh.filter((bug) => !waived.has(String(bug.id)));
  const waivedHigh = facts.openHigh.filter((bug) => waived.has(String(bug.id)));
  const outstandingIntegrity = (facts.integrity ? facts.integrity.broken_active : 0) + (facts.materialRefs ? facts.materialRefs.active_critical : 0);
  const workflows = (release.affected_workflows || []).map((row) => ({ name: String(row.name || ''), retested: row.retested === true }));
  const workflowsPending = workflows.filter((row) => !row.retested);
  const reg = facts.regression;
  const warnings = facts.warnings.slice();

  const label = (row) => row.test_id || row.title || 'case';
  const bugLabels = (rows, max) => rows.slice(0, max).map(bugRef).join(', ') + (rows.length > max ? ' +' + (rows.length - max) + ' more' : '');

  const criteria = [
    {
      key: 'critical_tests',
      label: '100% of critical test cases pass',
      blocking: true,
      satisfied: criticalOpen.length === 0,
      detail: facts.critical.length
        ? criticalOpen.length
          ? criticalOpen.length + ' of ' + facts.critical.length + ' critical case(s) not passing: ' + criticalOpen.slice(0, 5).map(label).join(', ')
          : facts.critical.length + ' critical case(s) passed'
        : 'No critical-priority test cases are recorded for this release',
    },
    {
      key: 'pass_rate',
      label: 'Overall test pass rate of at least ' + PASS_RATE_FLOOR + '%',
      blocking: true,
      satisfied: total > 0 && passRate >= PASS_RATE_FLOOR,
      detail: total ? passRate + '% passed across ' + total + ' case(s)' : 'No test cases are recorded for this release',
    },
    {
      key: 'required_tests_run',
      label: 'No required test left Not Run or Blocked',
      blocking: true,
      satisfied: facts.notRun.length === 0 && facts.blocked.length === 0,
      detail:
        facts.notRun.length || facts.blocked.length
          ? facts.notRun.length + ' not run' + (facts.notRun.length ? ' (' + facts.notRun.slice(0, 5).map(label).join(', ') + ')' : '') + ' · ' + facts.blocked.length + ' blocked'
          : 'All ' + total + ' case(s) have a result for this release',
    },
    {
      key: 'critical_bugs',
      label: 'Zero unresolved Critical bugs',
      blocking: true,
      satisfied: facts.openCritical.length === 0,
      detail: facts.openCritical.length ? facts.openCritical.length + ' open: ' + bugLabels(facts.openCritical, 4) : 'None open',
    },
    {
      key: 'high_bugs',
      label: 'Zero unresolved High bugs unless waived by the IT Manager',
      blocking: true,
      satisfied: unwaivedHigh.length === 0,
      detail: unwaivedHigh.length
        ? unwaivedHigh.length + ' open and unwaived: ' + bugLabels(unwaivedHigh, 4)
        : waivedHigh.length
          ? waivedHigh.length + ' waived by the IT Manager: ' + bugLabels(waivedHigh, 4)
          : 'None open',
    },
    {
      key: 'playwright_regression',
      label: 'All required Playwright regression tests pass',
      blocking: true,
      satisfied: reg.total > 0 && reg.not_passed === 0,
      detail: reg.total
        ? reg.passed + ' of ' + reg.total + ' automated test(s) passed' + (reg.not_passed ? ' — ' + reg.not_passed + ' not passing' : '')
        : 'No Playwright run has been imported for this release',
    },
    {
      key: 'workflows_retested',
      label: 'All affected workflows retested',
      blocking: true,
      satisfied: workflowsPending.length === 0,
      detail: workflows.length
        ? workflowsPending.length
          ? workflowsPending.length + ' of ' + workflows.length + ' not retested: ' + workflowsPending.slice(0, 5).map((row) => row.name).join(', ')
          : 'All ' + workflows.length + ' affected workflow(s) retested'
        : 'No affected workflows recorded for this release',
    },
    {
      key: 'protected_issues',
      label: 'No unresolved security, data integrity, financial or contract-value issues',
      blocking: true,
      satisfied: facts.protectedBugs.length === 0 && outstandingIntegrity === 0,
      detail: (facts.protectedBugs.length || outstandingIntegrity)
        ? [
            facts.protectedBugs.length ? facts.protectedBugs.length + ' open Critical/High issue(s) in ' + PROTECTED_MODULES.join(', ') + ': ' + bugLabels(facts.protectedBugs, 4) : '',
            outstandingIntegrity ? outstandingIntegrity + ' unresolved data-integrity reference(s)' + (facts.integrity && facts.integrity.at ? ' — latest investigation ' + String(facts.integrity.at).slice(0, 10) : '') : '',
          ].filter(Boolean).join(' · ')
        : 'No open security, data-integrity, financial or contract-value issues',
    },
  ];

  // Residual risk that keeps a passing release at At Risk.
  if (waivedHigh.length) warnings.push(waivedHigh.length + ' unresolved High bug(s) shipped under an IT Manager exception');
  if (facts.failed.length) warnings.push(facts.failed.length + ' test case(s) failing: ' + facts.failed.slice(0, 5).map(label).join(', '));
  if (facts.skipped.length) warnings.push(facts.skipped.length + ' test case(s) skipped');
  if (facts.openLower.length) warnings.push(facts.openLower.length + ' unresolved Medium/Low bug(s)');
  if (facts.protectedLower.length) warnings.push(facts.protectedLower.length + ' lower-severity issue(s) open in ' + PROTECTED_MODULES.join(', '));
  if (!workflows.length) warnings.push('No affected workflows are recorded for this release');
  if (!facts.critical.length) warnings.push('No critical-priority test cases are recorded for this release');

  const counts = {
    test_total: total,
    test_passed: facts.passed.length,
    test_failed: facts.failed.length,
    test_blocked: facts.blocked.length,
    test_skipped: facts.skipped.length,
    test_not_run: facts.notRun.length,
    pass_rate: passRate,
    critical_total: facts.critical.length,
    critical_passed: facts.critical.length - criticalOpen.length,
    open_bugs: facts.openCritical.length + facts.openHigh.length + facts.openLower.length,
    open_critical: facts.openCritical.length,
    open_high: facts.openHigh.length,
    open_high_waived: waivedHigh.length,
    open_lower: facts.openLower.length,
    regression_total: reg.total,
    regression_passed: reg.passed,
    regression_not_passed: reg.not_passed,
    regression_run_at: reg.run_at,
    workflows_total: workflows.length,
    workflows_retested: workflows.length - workflowsPending.length,
    protected_open: facts.protectedBugs.length,
    integrity_open: outstandingIntegrity,
    commit_short: facts.commit ? facts.commit.short_sha : '',
    commit_date: facts.commit ? facts.commit.date : '',
    not_passing_tests: facts.tests.filter((row) => row.result !== 'Passed').slice(0, 20),
  };

  return {
    criteria,
    counts,
    warnings: Array.from(new Set(warnings.filter(Boolean))),
    blocking_reasons: criteria.filter((row) => row.blocking && !row.satisfied).map((row) => row.label + ' — ' + row.detail),
  };
}

/** Blocked when a blocking criterion fails, At Risk while warnings remain. */
export function statusFor(criteria, warnings) {
  if (criteria.some((row) => row.blocking && !row.satisfied)) return 'Blocked';
  return warnings.length ? 'At Risk' : 'Ready for Release';
}

/**
 * Evaluate one release, record the result on its record, and invalidate a
 * standing approval when the linked code moved or the criteria stopped being
 * met. Returns the updated record.
 */
export async function applyEvaluation(base44, release, shared, actor, factsOverride) {
  const svc = base44.asServiceRole.entities;
  const facts = factsOverride || (await collectReleaseFacts(base44, release, shared));
  const exceptions = Array.isArray(release.exceptions) ? release.exceptions : [];
  const result = evaluateRelease(facts, release, exceptions.map((row) => row.bug_id));
  const warnings = result.warnings.slice();
  let activity = Array.isArray(release.activity) ? release.activity.slice() : [];
  const now = new Date().toISOString();
  const actorEmail = actor && actor.email ? actor.email : '';
  const actorName = actor && actor.name ? actor.name : '';

  const patch = {
    criteria: result.criteria,
    blocking_reasons: result.blocking_reasons,
    warnings,
    counts: result.counts,
    evaluated_at: now,
    evaluated_by_name: actorName,
  };

  if (facts.commit) {
    patch.commit_sha = facts.commit.full_sha;
    patch.commit_short = facts.commit.short_sha;
    patch.commit_message = facts.commit.message;
    patch.commit_author = facts.commit.author;
    patch.commit_date = facts.commit.date;
    patch.commit_url = facts.commit.url;
    patch.commit_checked_at = now;
  }

  const previousCommit = String(release.commit_sha || '');
  if (facts.commit && facts.commit.full_sha && facts.commit.full_sha !== previousCommit) {
    activity.push({
      at: now,
      by: actorEmail,
      by_name: actorName,
      action: previousCommit ? 'Commit changed' : 'Commit linked',
      detail: facts.commit.short_sha + ' on ' + (release.branch || 'main') + (facts.commit.message ? ' — ' + facts.commit.message : ''),
    });
  }

  if (release.approved === true) {
    const approvedSha = String(release.approved_commit_sha || '');
    const currentSha = facts.commit ? facts.commit.full_sha : '';
    const failing = result.criteria.filter((row) => row.blocking && !row.satisfied);
    let reason = '';
    if (currentSha && approvedSha && currentSha !== approvedSha) {
      reason = 'the code changed after approval (' + (release.branch || 'main') + ' moved to ' + facts.commit.short_sha + ')';
    } else if (currentSha && failing.length) {
      reason = 'the criteria stopped being met: ' + failing[0].label;
    }
    if (reason) {
      patch.approved = false;
      patch.approval_invalidated_at = now;
      patch.approval_invalidated_reason = 'Approval invalidated — ' + reason + '. A fresh IT Manager approval is required.';
      warnings.push('Approval invalidated — ' + reason);
      activity.push({ at: now, by: actorEmail, by_name: actorName, action: 'Approval invalidated', detail: reason });
    }
  }

  patch.warnings = warnings;
  const status = statusFor(result.criteria, warnings);
  patch.status = status;
  if (status !== release.status) {
    activity.push({
      at: now,
      by: actorEmail,
      by_name: actorName,
      action: 'Gate status ' + status,
      detail: result.blocking_reasons.length
        ? result.blocking_reasons.slice(0, 3).join(' · ')
        : warnings.slice(0, 3).join(' · '),
    });
  }

  if (activity.length > ACTIVITY_CAP) activity = activity.slice(-ACTIVITY_CAP);
  patch.activity = activity;

  const updated = await svc.QARelease.update(release.id, patch);
  return updated || Object.assign({}, release, patch);
}