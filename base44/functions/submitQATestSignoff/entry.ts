import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { normalizeEmail, pageItems, escapeHtml, buildQaEmailHtml } from '../../shared/qaEmail.ts';
import { sendEmailToEach } from '../../shared/sendEmailToEach.ts';

const DEFAULT_ORIGIN = 'https://tricoast-os.com';

/**
 * Submits a QA test for admin sign-off.
 *   - validates the selected reviewer is a real admin,
 *   - stores the request (snapshot of the test) so it lands in the Approvals page,
 *   - emails that admin exactly once.
 * A failed email never loses the request: it is saved and the failure is recorded.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    let user = null;
    try {
      user = await base44.auth.me();
    } catch (error) {
      user = null;
    }
    if (!user?.email) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    let body = {};
    try {
      body = await req.json();
    } catch (error) {
      body = {};
    }

    const testCaseId = body.test_case_id || body.testCaseId;
    const approverEmail = normalizeEmail(body.approver_email || body.approverEmail);
    if (!testCaseId) return Response.json({ error: 'test_case_id required' }, { status: 400 });
    if (!approverEmail) return Response.json({ error: 'Choose the admin who should review this test.' }, { status: 400 });

    const svc = base44.asServiceRole.entities;

    let testCase = null;
    try {
      testCase = await svc.QATestCase.get(testCaseId);
    } catch (error) {
      testCase = null;
    }
    if (!testCase) return Response.json({ error: 'Test case not found' }, { status: 404 });

    // The reviewer must be an admin — only admins decide QA sign-offs.
    const users = pageItems(await svc.User.list('-created_date', 500));
    const approver = users.find((row) => normalizeEmail(row.email) === approverEmail);
    if (!approver) return Response.json({ error: 'That reviewer could not be found.' }, { status: 400 });
    if (String(approver.role || '').toLowerCase() !== 'admin') {
      return Response.json({ error: 'Sign-off must go to an admin.' }, { status: 400 });
    }

    // One open request per test, so the approvals queue never stacks duplicates.
    const open = pageItems(await svc.QATestSignoff.filter({ test_case_id: testCase.id, status: 'Pending' }));
    if (open.length) {
      const who = open[0].approver_name || open[0].approver_email || 'an admin';
      return Response.json({ error: 'This test is already awaiting sign-off from ' + who + '.' }, { status: 409 });
    }

    let settings = {};
    try {
      settings = pageItems(await svc.QASettings.list('-created_date', 1))[0] || {};
    } catch (error) {
      settings = {};
    }

    const requestedBy = { email: normalizeEmail(user.email), name: user.full_name || user.email };
    const requestNote = String(body.note || '').trim();

    const record = await svc.QATestSignoff.create({
      test_case_id: testCase.id,
      test_id: testCase.test_id || '',
      title: testCase.title || 'Untitled test',
      module: testCase.module || '',
      priority: testCase.priority || 'Medium',
      environment: testCase.environment || settings.default_environment || 'Staging',
      release: testCase.release || settings.release || '',
      app_version: settings.app_version || '',
      description: testCase.description || '',
      expected_result: testCase.expected_result || '',
      steps: Array.isArray(testCase.steps) ? testCase.steps : [],
      last_result: testCase.last_result || '',
      last_run_at: testCase.last_run_at || '',
      requested_by_email: requestedBy.email,
      requested_by_name: requestedBy.name,
      requested_at: new Date().toISOString(),
      request_note: requestNote,
      approver_email: approverEmail,
      approver_name: approver.full_name || approver.email,
      status: 'Pending',
      decision_notes: '',
    });

    const origin = String(req.headers.get('X-Base44-App-Url') || DEFAULT_ORIGIN).replace(/\/+$/, '');
    const steps = Array.isArray(record.steps) ? record.steps : [];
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
    const noteHtml = requestNote
      ? '<div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;margin-top:16px;padding:16px">' +
        '<p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#6a7181;text-transform:uppercase">Note from the test manager</p>' +
        '<p style="margin:0;font-size:13px;line-height:1.6;white-space:pre-wrap">' + escapeHtml(requestNote) + '</p></div>'
      : '';

    const html = buildQaEmailHtml({
      heading: 'QA test sent for your sign-off',
      subheading: (record.test_id ? record.test_id + ' — ' : '') + record.title,
      rows: [
        ['Test', record.title],
        ['Test ID', record.test_id || '—'],
        ['Module', record.module || '—'],
        ['Priority', record.priority || '—'],
        ['Environment', record.environment || '—'],
        ['Release', record.release || '—'],
        ['Latest result', record.last_result || 'Not run yet'],
        ['Requested by', requestedBy.name + ' <' + requestedBy.email + '>'],
      ],
      innerHtml: stepsHtml + noteHtml,
      linkHref: origin + '/approvals',
      linkLabel: 'Review in Approvals',
      footer: 'Sent from Tri Coast OS — QA module.',
    });

    let emailSentAt = '';
    let emailError = '';
    try {
      await sendEmailToEach(base44.asServiceRole, {
        to: approverEmail,
        subject: 'QA sign-off requested — ' + (record.test_id ? '[' + record.test_id + '] ' : '') + record.title,
        body: html,
      });
      emailSentAt = new Date().toISOString();
    } catch (error) {
      emailError = error?.message || 'Email could not be sent';
    }

    let signoff = record;
    try {
      signoff = await svc.QATestSignoff.update(record.id, {
        email_sent_at: emailSentAt,
        email_error: emailError,
      });
    } catch (error) {
      // The request is already saved; a failed status stamp must not undo it.
    }

    return Response.json({ signoff, email_sent: !!emailSentAt, email_error: emailError || null });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}