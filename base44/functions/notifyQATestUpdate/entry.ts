import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { normalizeEmail, escapeHtml, buildQaEmailHtml } from '../../shared/qaEmail.ts';

const DEFAULT_ORIGIN = 'https://tricoast-os.base44.app';

// Administrator alerted whenever an assigned tester updates a test case.
const TECH_ADMIN_EMAIL = 'techadmin@tricoastrenos.com';

/**
 * Notifies the right person when an existing QA test case is updated:
 *  - assigned tester is the actor -> alert techadmin@tricoastrenos.com
 *  - admin is the actor (and not the assigned tester) -> alert the assigned tester
 *
 * Creates and QATestRun changes never trigger this. A missing tester email
 * on an admin edit means there is no one to alert, so nothing is sent.
 * Notification failures never block the caller: the case is already saved,
 * so errors are returned, not thrown.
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

    const actorEmail = normalizeEmail(user.email);
    const actorName = user.full_name || user.email || '';
    const testerEmail = normalizeEmail(testCase.tester_email);
    const isAdmin = user.role === 'admin' || user.role === 'data_admin';

    // Decide who (if anyone) should be alerted about this update.
    let recipients = [];
    if (testerEmail && actorEmail === testerEmail) {
      // The assigned tester updated their own case -> alert tech admin.
      recipients = [normalizeEmail(TECH_ADMIN_EMAIL)].filter(Boolean);
    } else if (isAdmin && testerEmail && actorEmail !== testerEmail) {
      // An admin (not the tester) updated the case -> alert the tester.
      recipients = [testerEmail];
    }
    // Other staff or automated edits: no alert.

    if (!recipients.length) {
      return Response.json({ sent: false, reason: 'no recipient for this update' });
    }

    const origin = String(req.headers.get('X-Base44-App-Url') || DEFAULT_ORIGIN).replace(/\/+$/, '');
    const caseLink = origin + '/qa?case=' + encodeURIComponent(testCase.id);
    const label = testCase.test_id ? '[' + testCase.test_id + '] ' : '';
    const caseTitle = label + (testCase.title || 'Untitled');
    const updatedFor = new Date().toLocaleString('en-CA', { timeZone: 'America/Toronto' });

    const testerIsActor = testerEmail && actorEmail === testerEmail;
    const heading = testerIsActor
      ? 'A QA test case was updated by its tester'
      : 'A QA test case assigned to you was updated by an administrator';
    const subject = testerIsActor
      ? 'QA test case updated by tester — ' + caseTitle
      : 'Your QA test case was updated — ' + caseTitle;

    const message =
      'QA test case updated: ' + caseTitle +
      (testCase.module ? ' (' + testCase.module + ')' : '') +
      ' — updated by ' + (actorName || actorEmail) + ' on ' + updatedFor;

    await Promise.all(
      recipients.map((email) =>
        svc.Notification
          .create({ user_email: email, type: 'qa_bug', message })
          .catch(() => null)
      )
    );

    const rows = [
      ['Test case', caseTitle],
      ['Module', testCase.module || '—'],
      ['Priority', testCase.priority || '—'],
      ['Environment', testCase.environment || '—'],
      ['Release', testCase.release || '—'],
      ['Assigned tester', (testCase.tester_name || testCase.tester_email || 'Unassigned')],
      ['Updated by', (actorName || '') + (actorEmail ? ' <' + actorEmail + '>' : '')],
      ['Updated at', updatedFor],
    ];

    const html = buildQaEmailHtml({
      heading,
      subheading: 'Tri Coast OS — QA module',
      rows,
      linkHref: caseLink,
      linkLabel: 'Open the QA Dashboard',
    });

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