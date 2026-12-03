// Shared, side-effect-free rules for the QA sign-off flow.
// The submit and decide backend functions own the entity I/O; every rule that
// decides who may review, what gets snapshotted and what the alert says lives
// here, so the flow can be regression-tested without a database.

import { buildQaEmailHtml, escapeHtml, normalizeEmail } from './qaEmail.ts';

export const PENDING = 'Pending';

export function isAdmin(user) {
  return String(user?.role || '').toLowerCase() === 'admin';
}

/**
 * The reviewer must be a real app user holding the admin role.
 * Returns { approver } on success, or { error, status } to hand straight back.
 */
export function resolveApprover(users, email) {
  const wanted = normalizeEmail(email);
  if (!wanted) return { error: 'Choose the admin who should review this test.', status: 400 };
  const approver = (Array.isArray(users) ? users : []).find((row) => normalizeEmail(row?.email) === wanted);
  if (!approver) return { error: 'That reviewer could not be found.', status: 400 };
  if (!isAdmin(approver)) return { error: 'Sign-off must go to an admin.', status: 400 };
  return { approver };
}

/** The one open request for a test, so the approvals queue never stacks duplicates. */
export function findPendingSignoff(signoffs) {
  return (Array.isArray(signoffs) ? signoffs : []).find((row) => row?.status === PENDING) || null;
}

export function duplicateSignoffError(pending) {
  const who = pending?.approver_name || pending?.approver_email || 'an admin';
  return 'This test is already awaiting sign-off from ' + who + '.';
}

/**
 * The snapshot the reviewer signs off, frozen at submission time so a later
 * edit of the test case can never change what was approved.
 */
export function buildSignoffRecord({ testCase, settings = {}, approver, requestedBy = {}, note = '', now = new Date() }) {
  const steps = Array.isArray(testCase?.steps) ? testCase.steps : [];
  return {
    test_case_id: testCase?.id || '',
    test_id: testCase?.test_id || '',
    title: testCase?.title || 'Untitled test',
    module: testCase?.module || '',
    priority: testCase?.priority || 'Medium',
    environment: testCase?.environment || settings.default_environment || 'Staging',
    release: testCase?.release || settings.release || '',
    app_version: settings.app_version || '',
    description: testCase?.description || '',
    expected_result: testCase?.expected_result || '',
    steps,
    last_result: testCase?.last_result || '',
    last_run_at: testCase?.last_run_at || '',
    requested_by_email: normalizeEmail(requestedBy.email),
    requested_by_name: requestedBy.name || requestedBy.email || '',
    requested_at: (now instanceof Date ? now : new Date(now)).toISOString(),
    request_note: String(note || '').trim(),
    approver_email: normalizeEmail(approver?.email),
    approver_name: approver?.full_name || approver?.email || '',
    status: PENDING,
    decision_notes: '',
  };
}

/** Only the two real decisions are accepted; anything else is no decision. */
export function parseDecision(value) {
  if (value === 'Approved') return 'Approved';
  if (value === 'Rejected') return 'Rejected';
  return '';
}

/** Who may decide, and only once. */
export function validateDecision({ user, signoff, decision }) {
  if (!isAdmin(user)) return { error: 'Only an admin can decide a QA sign-off.', status: 403 };
  if (!signoff) return { error: 'Sign-off request not found', status: 404 };
  if (!parseDecision(decision)) return { error: 'decision must be Approved or Rejected', status: 400 };
  if (signoff.status !== PENDING) {
    return {
      error: 'This sign-off has already been ' + String(signoff.status || '').toLowerCase() + '.',
      status: 409,
    };
  }
  return { ok: true, decision: parseDecision(decision) };
}

export function signoffSubject(record) {
  return (
    'QA sign-off requested — ' +
    (record?.test_id ? '[' + record.test_id + '] ' : '') +
    (record?.title || 'Untitled test')
  );
}

/** The alert the selected admin receives. All user text is escaped. */
export function buildSignoffEmail({ record, origin }) {
  const steps = Array.isArray(record?.steps) ? record.steps : [];
  const stepsHtml = steps.length
    ? '<div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;margin-top:16px;padding:16px">' +
      '<p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#6a7181;text-transform:uppercase">Steps</p>' +
      '<ol style="margin:0;padding-left:18px;font-size:13px;line-height:1.6;color:#141d2e">' +
      steps
        .map((step) => {
          const action = escapeHtml(step?.step || '');
          const expected = step?.expected ? ' — expected: ' + escapeHtml(step.expected) : '';
          return '<li style="margin-bottom:4px">' + action + expected + '</li>';
        })
        .join('') +
      '</ol></div>'
    : '';
  const noteHtml = record?.request_note
    ? '<div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;margin-top:16px;padding:16px">' +
      '<p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#6a7181;text-transform:uppercase">Note from the test manager</p>' +
      '<p style="margin:0;font-size:13px;line-height:1.6;white-space:pre-wrap">' +
      escapeHtml(record.request_note) +
      '</p></div>'
    : '';

  const html = buildQaEmailHtml({
    heading: 'QA test sent for your sign-off',
    subheading: (record?.test_id ? record.test_id + ' — ' : '') + (record?.title || ''),
    rows: [
      ['Test', record?.title],
      ['Test ID', record?.test_id || '—'],
      ['Module', record?.module || '—'],
      ['Priority', record?.priority || '—'],
      ['Environment', record?.environment || '—'],
      ['Release', record?.release || '—'],
      ['Latest result', record?.last_result || 'Not run yet'],
      ['Requested by', (record?.requested_by_name || '') + ' <' + (record?.requested_by_email || '') + '>'],
    ],
    innerHtml: stepsHtml + noteHtml,
    linkHref: String(origin || '').replace(/\/+$/, '') + '/approvals',
    linkLabel: 'Review in Approvals',
    footer: 'Sent from Tri Coast OS — QA module.',
  });

  return { subject: signoffSubject(record), html };
}

/** Only the test manager who submitted the request may nudge, and only while it is still open. */
export function validateNudge({ user, signoff }) {
  if (!signoff) return { error: 'Sign-off request not found', status: 404 };
  if (signoff.status !== PENDING) {
    return {
      error: 'This sign-off has already been ' + String(signoff.status || '').toLowerCase() + '.',
      status: 409,
    };
  }
  // The requester can always remind their reviewer; an admin may nudge any open
  // request (they see every sign-off and often submit under more than one login).
  if (!isAdmin(user) && normalizeEmail(user?.email) !== normalizeEmail(signoff.requested_by_email)) {
    return { error: 'Only the test manager who requested this sign-off can send a reminder.', status: 403 };
  }
  if (!normalizeEmail(signoff.approver_email)) {
    return { error: 'This sign-off has no reviewer to remind.', status: 400 };
  }
  return { ok: true };
}

/** How long the request has been waiting, in plain words. */
export function waitingLabel(requestedAt, now = new Date()) {
  const started = requestedAt ? new Date(requestedAt) : null;
  if (!started || Number.isNaN(started.getTime())) return '—';
  const hours = Math.floor(((now instanceof Date ? now : new Date(now)).getTime() - started.getTime()) / 3600000);
  if (hours < 1) return 'Less than an hour';
  if (hours < 24) return hours + (hours === 1 ? ' hour' : ' hours');
  const days = Math.floor(hours / 24);
  return days + (days === 1 ? ' day' : ' days');
}

export function signoffNudgeSubject(record) {
  return (
    'Reminder: QA sign-off still waiting' +
    (record?.test_id ? ' [' + record.test_id + ']' : '') +
    (record?.title ? ' ' + record.title : '')
  );
}

/** The reminder the reviewer receives while a request is still open. */
export function buildSignoffNudgeEmail({ record, origin, sentBy, nudgeCount = 1, now = new Date() }) {
  const who = sentBy?.full_name || sentBy?.email || record?.requested_by_name || 'The test manager';
  const noteHtml = record?.request_note
    ? '<div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;margin-top:16px;padding:16px">' +
      '<p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#6a7181;text-transform:uppercase">Note from the test manager</p>' +
      '<p style="margin:0;font-size:13px;line-height:1.6;white-space:pre-wrap">' +
      escapeHtml(record.request_note) +
      '</p></div>'
    : '';

  const html = buildQaEmailHtml({
    heading: 'A QA test is still waiting for your sign-off',
    subheading: (record?.test_id ? record.test_id + ' ' : '') + (record?.title || ''),
    rows: [
      ['Test', record?.title],
      ['Test ID', record?.test_id || '—'],
      ['Module', record?.module || '—'],
      ['Priority', record?.priority || '—'],
      ['Requested by', who + ' <' + (record?.requested_by_email || '') + '>'],
      ['Waiting', waitingLabel(record?.requested_at, now)],
      ['Reminder', '#' + nudgeCount],
    ],
    innerHtml: noteHtml,
    linkHref: String(origin || '').replace(/\/+$/, '') + '/approvals',
    linkLabel: 'Review in Approvals',
    footer: 'Sent from Tri Coast OS — QA module.',
  });

  return { subject: signoffNudgeSubject(record), html };
}