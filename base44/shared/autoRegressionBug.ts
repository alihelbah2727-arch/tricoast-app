// Phase 4 — turn failed automated regression results into actionable QA bugs.
//
// importRegressionResults calls processRegressionFailures after it writes the
// QARegressionResult rows. For every failed row it creates, updates or reopens
// one QABug keyed by automation_key (the linked test case, or the source + test
// name), so repeated CI runs of the same failing test converge on a single bug
// instead of piling up duplicates. A passing run never auto-closes a bug; a
// later failure after Resolved/Closed reopens it. Notifications are sent only
// on create and reopen (not on every repeated failure), which is the dedupe.

import { pageItems, normalizeEmail, resolveItManagers } from './qaAccess.ts';
import { escapeHtml } from './qaEmail.ts';

export const AUTO_REPORTER_EMAIL = 'github-actions@tricoast-os.com';
export const AUTO_REPORTER_NAME = 'GitHub Actions';
const FAILURE_HISTORY_CAP = 12;
const ACTIVITY_CAP = 250;
const OPEN_STATUSES = ['Open', 'Triaged', 'In Progress', 'Ready for Retest', 'Reopened', 'Blocked'];
const SEVERITIES = ['Critical', 'High', 'Medium', 'Low'];
const DEFAULT_ORIGIN = 'https://tricoast-os.base44.app';

export function bugKey(row) {
  const linked = String((row && row.linked_test_case_id) || '').trim();
  if (linked) return 'tc:' + linked;
  const source = String((row && row.source) || 'Playwright').trim().toLowerCase();
  const name = String((row && row.test_name) || '').trim().toLowerCase();
  return 'auto:' + source + '::' + name;
}

export function severityFromCase(tc) {
  if (!tc) return 'Medium';
  const p = String(tc.priority || 'Medium');
  return SEVERITIES.indexOf(p) !== -1 ? p : 'Medium';
}

function historyEntry(ctx, row) {
  return {
    run_id: ctx.runId || '',
    run_at: ctx.runAt || new Date().toISOString(),
    commit_short: ctx.commitShort || '',
    workflow_run_url: ctx.runUrl || '',
    error_message: String((row && row.error_message) || '').slice(0, 500),
  };
}

function activityEntry(ctx, action, detail) {
  return {
    at: ctx.runAt || new Date().toISOString(),
    by: AUTO_REPORTER_EMAIL,
    by_name: AUTO_REPORTER_NAME,
    action,
    detail,
  };
}

/**
 * Create / update / reopen QABug records for every failed row in a regression
 * import. Returns the bugs that were created or reopened so the caller can
 * notify on those discrete events only.
 */
export async function processRegressionFailures(base44, rows, ctx) {
  const svc = base44.asServiceRole.entities;
  const failed = (rows || []).filter(
    (r) => r && (r.status === 'failed' || r.status === 'timedout' || r.status === 'interrupted')
  );
  if (!failed.length) return { created: [], reopened: [], updated: 0 };

  const keys = Array.from(new Set(failed.map(bugKey)));
  let existing = [];
  try {
    existing = pageItems(
      await svc.QABug.filter({ automation_key: { $in: keys }, is_deleted: { $ne: true } }, { sort: '-updated_date', limit: 200 })
    );
  } catch (error) {
    existing = [];
  }
  const byKey = new Map();
  existing.forEach((bug) => {
    if (bug.automation_key) byKey.set(bug.automation_key, bug);
  });

  // Linked test cases (module, severity, tester) — one bounded read.
  const caseIds = Array.from(new Set(failed.map((r) => r.linked_test_case_id).filter(Boolean)));
  const caseMap = new Map();
  if (caseIds.length) {
    try {
      const cases = pageItems(await svc.QATestCase.filter({ id: { $in: caseIds } }, { limit: 100 }));
      cases.forEach((c) => caseMap.set(c.id, c));
    } catch (error) {
      /* linking is a bonus */
    }
  }

  const created = [];
  const reopened = [];
  let updatedCount = 0;
  const seenKeys = new Set();

  for (const row of failed) {
    const key = bugKey(row);
    if (seenKeys.has(key)) continue; // multiple rows of one test -> one bug
    seenKeys.add(key);
    const existingBug = byKey.get(key);
    const tc = row.linked_test_case_id ? caseMap.get(row.linked_test_case_id) : null;
    const severity = severityFromCase(tc);
    const module = (tc && tc.module) || row.suite_name || 'QA Dashboard';
    const hist = historyEntry(ctx, row);
    const sourceLabel = row.source || 'Playwright';

    if (!existingBug) {
      const bug = {
        title: 'Regression failed: ' + (row.test_name || 'Untitled test'),
        description:
          'Automated ' + sourceLabel + ' test failed in CI' +
          (ctx.commitShort ? ' (commit ' + ctx.commitShort + ')' : '') + '.',
        module,
        severity,
        status: 'Open',
        reproduction_steps:
          'Run the ' + sourceLabel + ' suite — ' + (row.spec_file || row.suite_name || 'n/a') +
          (row.test_name ? ' :: ' + row.test_name : ''),
        actual_behavior: row.error_message || 'Test failed — see the GitHub Actions run for the full trace.',
        environment: ctx.environment || 'Staging',
        release: ctx.releaseVersion || '',
        reported_by_email: AUTO_REPORTER_EMAIL,
        reported_by_name: AUTO_REPORTER_NAME,
        assigned_tester_email: (tc && tc.tester_email) || '',
        assigned_tester_name: (tc && tc.tester_name) || '',
        linked_test_case_id: row.linked_test_case_id || '',
        linked_test_case_title: (tc && tc.title) || '',
        found_in_run_id: row.id || '',
        automation_key: key,
        source: sourceLabel,
        automation_spec: row.spec_file || '',
        is_automation_bug: true,
        first_failure_at: ctx.runAt || new Date().toISOString(),
        last_failure_at: ctx.runAt || new Date().toISOString(),
        first_failure_commit_short: ctx.commitShort || '',
        last_failure_commit_sha: ctx.commitSha || '',
        last_failure_commit_short: ctx.commitShort || '',
        last_failure_workflow_run_url: ctx.runUrl || '',
        last_failure_run_at: ctx.runAt || new Date().toISOString(),
        last_failure_error: row.error_message || '',
        failure_count: 1,
        failure_history: [hist],
        last_regression_result_id: row.id || '',
        activity: [
          activityEntry(
            ctx,
            'Regression bug created',
            sourceLabel + ' failed' + (ctx.commitShort ? ' @ ' + ctx.commitShort : '') + (ctx.runUrl ? ' — ' + ctx.runUrl : '')
          ),
        ],
      };
      try {
        const made = await svc.QABug.create(bug);
        created.push(made);
        byKey.set(key, made); // later rows of the same test update this one
      } catch (error) {
        /* never let a bug write fail the import */
      }
      continue;
    }

    const prev = existingBug;
    const isOpen = OPEN_STATUSES.indexOf(prev.status) !== -1;
    const commitChanged = (ctx.commitShort || '') !== String(prev.last_failure_commit_short || '');
    const histArr = ((prev.failure_history || []).concat([hist])).slice(-FAILURE_HISTORY_CAP);
    const patch = {
      last_failure_at: ctx.runAt || new Date().toISOString(),
      last_failure_commit_sha: ctx.commitSha || '',
      last_failure_commit_short: ctx.commitShort || '',
      last_failure_workflow_run_url: ctx.runUrl || '',
      last_failure_run_at: ctx.runAt || new Date().toISOString(),
      last_failure_error: row.error_message || '',
      failure_count: (prev.failure_count || 0) + 1,
      failure_history: histArr,
      last_regression_result_id: row.id || '',
      found_in_run_id: row.id || prev.found_in_run_id || '',
      // keep severity/module/tester fresh if the linked case was edited
      severity: prev.severity || severity,
      module: prev.module || module,
    };
    const activity = (prev.activity || []).slice();

    if (!isOpen) {
      patch.status = 'Reopened';
      patch.reopened_count = (prev.reopened_count || 0) + 1;
      patch.last_reopened_at = ctx.runAt || new Date().toISOString();
      // a recurrence is a fresh alert event — clear the prior alert stamp
      patch.regression_alert_sent_at = '';
      patch.regression_alert_sent_to = [];
      activity.push(
        activityEntry(
          ctx,
          'Regression recurred — bug reopened',
          sourceLabel + ' failed again' + (ctx.commitShort ? ' @ ' + ctx.commitShort : '') + (ctx.runUrl ? ' — ' + ctx.runUrl : '')
        )
      );
      patch.activity = activity.slice(-ACTIVITY_CAP);
      try {
        const updated = await svc.QABug.update(prev.id, patch);
        reopened.push(updated || Object.assign({}, prev, patch));
        byKey.set(key, reopened[reopened.length - 1]);
      } catch (error) {
        /* ignore */
      }
    } else {
      if (commitChanged) {
        activity.push(
          activityEntry(
            ctx,
            'Regression failed again',
            sourceLabel + ' still failing @ ' + (ctx.commitShort || '') + (ctx.runUrl ? ' — ' + ctx.runUrl : '')
          )
        );
      }
      patch.activity = activity.slice(-ACTIVITY_CAP);
      try {
        await svc.QABug.update(prev.id, patch);
        updatedCount += 1;
      } catch (error) {
        /* ignore */
      }
    }
  }

  return { created, reopened, updated: updatedCount };
}

function bugLink(bug) {
  return DEFAULT_ORIGIN + '/qa?bug=' + encodeURIComponent(bug.id);
}

/**
 * Alert the assigned developer/tester (and the IT Manager for Critical/High)
 * about newly created or reopened regression bugs. Called only on those two
 * discrete events, so a repeated failure of an already-open bug never alerts
 * again. Each alert also lands in the recipient's in-app notification bell.
 */
export async function notifyRegressionBugs(base44, bugs, ctx) {
  if (!bugs || !bugs.length) return [];
  const svc = base44.asServiceRole.entities;
  let itManagers = [];
  try {
    const { emails } = await resolveItManagers(base44);
    itManagers = emails || [];
  } catch (error) {
    itManagers = [];
  }
  const sent = [];
  for (const bug of bugs) {
    const dev = normalizeEmail(bug.assigned_developer_email);
    const tester = normalizeEmail(bug.assigned_tester_email);
    const isCritHigh = bug.severity === 'Critical' || bug.severity === 'High';
    const recipients = Array.from(
      new Set(
        [dev, tester]
          .concat(isCritHigh ? itManagers : [])
          .filter(Boolean)
      )
    );
    if (!recipients.length) {
      // no human assigned yet — route to the IT Manager so it is not lost
      recipients.push(...itManagers);
    }
    if (!recipients.length) continue;

    const label = bug.bug_id ? '[' + bug.bug_id + '] ' : '';
    const isReopen = bug.status === 'Reopened';
    const headline = (isReopen ? 'Regression bug reopened' : 'New regression bug') + ': ' + label + (bug.title || 'Untitled');
    const message =
      headline + (bug.module ? ' (' + bug.module + ')' : '') +
      (ctx.commitShort ? ' @ ' + ctx.commitShort : '') +
      (ctx.runUrl ? ' — ' + ctx.runUrl : '');

    await Promise.all(
      recipients.map((email) =>
        svc.Notification.create({ user_email: email, type: 'qa_bug', message }).catch(() => null)
      )
    );

    const rows = [
      ['Bug', label + (bug.title || 'Untitled')],
      ['Severity', bug.severity || 'Medium'],
      ['Status', bug.status || 'Open'],
      ['Module', bug.module || '—'],
      ['Source', bug.source || '—'],
      ['Spec', bug.automation_spec || '—'],
      ['Commit', ctx.commitShort || bug.last_failure_commit_short || '—'],
      ['First failed', bug.first_failure_at ? String(bug.first_failure_at).slice(0, 19).replace('T', ' ') : '—'],
      ['Last failed', bug.last_failure_at ? String(bug.last_failure_at).slice(0, 19).replace('T', ' ') : '—'],
      ['Failures', String(bug.failure_count || (isReopen ? 2 : 1))],
    ];
    const tableHtml = rows
      .map(
        (r) =>
          '<tr><td style="padding:6px 12px;color:#6a7181;font-weight:600;text-transform:uppercase;font-size:11px;white-space:nowrap">' +
          escapeHtml(r[0]) +
          '</td><td style="padding:6px 12px;color:#141d2e;font-size:14px">' +
          escapeHtml(r[1]) +
          '</td></tr>'
      )
      .join('');
    const ghLink = ctx.runUrl || bug.last_failure_workflow_run_url || '';
    const html =
      '<div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;color:#141d2e;background:#f6f7f9;padding:24px">' +
      '<div style="background:#f35f20;color:#000;padding:16px 20px;border-radius:10px 10px 0 0">' +
      '<h2 style="margin:0;font-size:18px">' + (isReopen ? 'A regression bug reopened' : 'A new regression bug was filed') + '</h2>' +
      '<p style="margin:4px 0 0;font-size:13px">Tri Coast OS — automated regression (Phase 4)</p></div>' +
      '<div style="background:#ffffff;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 10px 10px;overflow:hidden">' +
      '<table style="width:100%;border-collapse:collapse">' + tableHtml + '</table></div>' +
      '<div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;margin-top:16px;padding:16px">' +
      '<p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#6a7181;text-transform:uppercase">Failure trace</p>' +
      '<p style="margin:0;font-size:13px;line-height:1.6;white-space:pre-wrap;font-family:monospace">' + escapeHtml(bug.last_failure_error || bug.actual_behavior || 'Not supplied') + '</p></div>' +
      (ghLink
        ? '<a href="' + escapeHtml(ghLink) + '" style="display:inline-block;margin-top:12px;background:#141d2e;color:#fff;text-decoration:none;padding:11px 22px;border-radius:10px;font-size:13px;font-weight:700">Open the GitHub Actions run</a> '
        : '') +
      '<a href="' + bugLink(bug) + '" style="display:inline-block;margin-top:12px;margin-left:8px;background:#f35f20;color:#000;text-decoration:none;padding:11px 22px;border-radius:10px;font-size:13px;font-weight:700">Open the QA Dashboard</a>' +
      '<p style="margin:18px 0 0;color:#6a7181;font-size:11px">Filed automatically by the regression import. A later passing run does not close this bug; a tester resolves it after retesting.</p></div>';

    try {
      await base44.asServiceRole.integrations.Core.SendEmail({
        to: recipients.join(','),
        subject: (isReopen ? 'Reopened: ' : 'New regression bug: ') + label + (bug.title || ''),
        body: html,
      });
    } catch (error) {
      /* email is best-effort; the in-app notification still landed */
    }

    const now = new Date().toISOString();
    try {
      await svc.QABug.update(bug.id, {
        regression_alert_sent_at: now,
        regression_alert_sent_to: recipients,
        activity: (bug.activity || [])
          .concat([activityEntry(ctx, 'Regression alert sent', recipients.join(', '))])
          .slice(-ACTIVITY_CAP),
      });
    } catch (error) {
      /* ignore */
    }
    sent.push(bug.id);
  }
  return sent;
}

/**
 * Alert the IT Manager once per (release, commit) when a release is Blocked by
 * open Critical defects. Dedupe is by scanning the release activity trail for
 * a prior 'Critical block alert sent' entry for this commit, so no schema
 * change is needed and repeated re-evaluations of the same commit never
 * re-alert.
 */
export async function notifyReleaseBlockedByCritical(base44, release) {
  if (!release || release.status !== 'Blocked') return false;
  const openCritical = Number((release.counts && release.counts.open_critical) || 0);
  if (openCritical <= 0) return false;
  const commitShort = String((release.counts && release.counts.commit_short) || release.commit_short || '').trim();
  if (!commitShort) return false;

  const activity = Array.isArray(release.activity) ? release.activity : [];
  const already = activity.some(
    (entry) =>
      entry &&
      entry.action === 'Critical block alert sent' &&
      String(entry.detail || '').indexOf(commitShort) !== -1
  );
  if (already) return false;

  let itManagers = [];
  try {
    const { emails } = await resolveItManagers(base44);
    itManagers = emails || [];
  } catch (error) {
    itManagers = [];
  }
  if (!itManagers.length) return false;

  const label = release.version ? '[release ' + release.version + '] ' : '';
  const message =
    'Release ' + (release.version || '') + ' is blocked by ' + openCritical +
    ' open Critical defect(s) on commit ' + commitShort + '.';

  await Promise.all(
    itManagers.map((email) =>
      base44.asServiceRole.entities.Notification.create({ user_email: email, type: 'qa_bug', message }).catch(() => null)
    )
  );

  const rows = [
    ['Release', release.version || '—'],
    ['Status', release.status],
    ['Open Critical', String(openCritical)],
    ['Commit', commitShort],
    ['Blocking reasons', (release.blocking_reasons || []).slice(0, 3).join(' · ') || '—'],
  ];
  const tableHtml = rows
    .map(
      (r) =>
        '<tr><td style="padding:6px 12px;color:#6a7181;font-weight:600;text-transform:uppercase;font-size:11px;white-space:nowrap">' +
        escapeHtml(r[0]) +
        '</td><td style="padding:6px 12px;color:#141d2e;font-size:14px">' +
        escapeHtml(r[1]) +
        '</td></tr>'
    )
    .join('');
  const html =
    '<div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;color:#141d2e;background:#f6f7f9;padding:24px">' +
    '<div style="background:#b91c1c;color:#fff;padding:16px 20px;border-radius:10px 10px 0 0">' +
    '<h2 style="margin:0;font-size:18px">Release blocked by critical defects</h2>' +
    '<p style="margin:4px 0 0;font-size:13px">Tri Coast OS — QA Release Gate</p></div>' +
    '<div style="background:#ffffff;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 10px 10px;overflow:hidden">' +
    '<table style="width:100%;border-collapse:collapse">' + tableHtml + '</table></div>' +
    '<p style="margin:16px 0 0;font-size:13px;color:#6a7181">The release cannot be approved until every Critical defect is resolved and verified. This alert is sent once per commit.</p></div>';

  try {
    await base44.asServiceRole.integrations.Core.SendEmail({
      to: itManagers.join(','),
      subject: label + 'release blocked by critical defects (' + commitShort + ')',
      body: html,
    });
  } catch (error) {
    /* best-effort */
  }

  const now = new Date().toISOString();
  try {
    await base44.asServiceRole.entities.QARelease.update(release.id, {
      activity: activity
        .concat([{ at: now, by: AUTO_REPORTER_EMAIL, by_name: AUTO_REPORTER_NAME, action: 'Critical block alert sent', detail: commitShort + ' · ' + openCritical + ' critical' }])
        .slice(-ACTIVITY_CAP),
    });
  } catch (error) {
    /* ignore */
  }
  return true;
}