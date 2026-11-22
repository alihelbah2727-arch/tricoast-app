import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { normalizeEmail, escapeHtml, buildQaEmailHtml } from '../../shared/qaEmail.ts';

const DEFAULT_ORIGIN = 'https://tricoast-os.base44.app';

// Recipients who are notified whenever a new QA test case is created.
const DEFAULT_RECIPIENTS = [
  'tamara.alasi@tricoastrenos.com',
  'jave@tricoastrenos.com',
];

/**
 * Notifies the configured QA test recipients that a new test case has been
 * created and assigned. Sends one email to all recipients and an in-app
 * notification bell entry to each. Failure to notify never blocks the caller:
 * the test case is already saved, so errors are returned, not thrown.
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

    const testCaseId = body.test_case_id || body.testCaseId;
    if (!testCaseId) return Response.json({ error: 'test_case_id required' }, { status: 400 });

    const svc = base44.asServiceRole.entities;
    let testCase = null;
    try {
      testCase = await svc.QATestCase.get(testCaseId);
    } catch (error) {
      testCase = null;
    }
    if (!testCase) return Response.json({ error: 'Test case not found' }, { status: 404 });

    // Allow callers to override the recipient list, but default to the
    // configured QA testers. Extra recipients from the payload are merged in.
    const extra = Array.isArray(body.recipients) ? body.recipients : [];
    const recipients = Array.from(
      new Set(
        DEFAULT_RECIPIENTS.concat(extra).map(normalizeEmail).filter(Boolean)
      )
    );
    if (!recipients.length) {
      return Response.json({ sent: false, reason: 'no recipients configured' });
    }

    const actorEmail = normalizeEmail(user.email);
    const actorName = user.full_name || user.email || '';
    const origin = String(req.headers.get('X-Base44-App-Url') || DEFAULT_ORIGIN).replace(/\/+$/, '');
    const caseLink = origin + '/qa?case=' + encodeURIComponent(testCase.id);
    const label = testCase.test_id ? '[' + testCase.test_id + '] ' : '';

    const message =
      'New QA test case assigned: ' + label + (testCase.title || 'Untitled') +
      (testCase.module ? ' (' + testCase.module + ')' : '') +
      ' — created by ' + (actorName || actorEmail);

    await Promise.all(
      recipients.map((email) =>
        svc.Notification
          .create({ user_email: email, type: 'qa_bug', message })
          .catch(() => null)
      )
    );

    const rows = [
      ['Test case', label + (testCase.title || 'Untitled')],
      ['Module', testCase.module || '—'],
      ['Priority', testCase.priority || '—'],
      ['Environment', testCase.environment || '—'],
      ['Release', testCase.release || '—'],
      ['Type', testCase.test_type || 'Manual'],
      ['Assigned tester', (testCase.tester_name || testCase.tester_email || 'Unassigned')],
      ['Created by', (actorName || '') + (actorEmail ? ' <' + actorEmail + '>' : '')],
    ];

    const stepsHtml = (testCase.steps || [])
      .filter((row) => (row.step || '').trim() || (row.expected || '').trim())
      .map((row, index) =>
        '<tr><td style="padding:6px 12px;color:#6a7181;font-weight:600;vertical-align:top;width:32px">' +
        (index + 1) +
        '</td><td style="padding:6px 12px;color:#141d2e;font-size:13px;line-height:1.6"><b>' +
        escapeHtml(row.step || '') +
        '</b>' +
        (row.expected ? '<br/><span style="color:#6a7181">Expected: ' + escapeHtml(row.expected) + '</span>' : '') +
        '</td></tr>'
      )
      .join('');

    const innerHtml = stepsHtml
      ? '<div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;margin-top:16px;padding:16px">' +
        '<p style="margin:0 0 8px;font-size:12px;font-weight:700;color:#6a7181;text-transform:uppercase">Steps</p>' +
        '<table style="width:100%;border-collapse:collapse">' + stepsHtml + '</table></div>'
      : '';

    const html = buildQaEmailHtml({
      heading: 'A new QA test case has been assigned to you',
      subheading: 'Tri Coast OS — QA module',
      rows,
      innerHtml,
      linkHref: caseLink,
      linkLabel: 'Open the QA Dashboard',
    });

    const subject = 'New QA test case assigned — ' + label + (testCase.title || '');
    await Promise.all(
      recipients.map((email) =>
        base44.asServiceRole.integrations.Core.SendEmail({ to: email, subject, body: html })
      )
    );

    return Response.json({ sent: true, recipients });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}