import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { normalizeEmail, pageItems } from '../../shared/qaEmail.ts';
import { sendEmailToEach } from '../../shared/sendEmailToEach.ts';
import {
  resolveApprover,
  findPendingSignoff,
  duplicateSignoffError,
  buildSignoffRecord,
  buildSignoffEmail,
} from '../../shared/qaSignoff.ts';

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
    const approverCheck = resolveApprover(pageItems(await svc.User.list('-created_date', 500)), approverEmail);
    if (approverCheck.error) return Response.json({ error: approverCheck.error }, { status: approverCheck.status });
    const approver = approverCheck.approver;

    // One open request per test, so the approvals queue never stacks duplicates.
    const pending = findPendingSignoff(
      pageItems(await svc.QATestSignoff.filter({ test_case_id: testCase.id, status: 'Pending' }))
    );
    if (pending) return Response.json({ error: duplicateSignoffError(pending) }, { status: 409 });

    let settings = {};
    try {
      settings = pageItems(await svc.QASettings.list('-created_date', 1))[0] || {};
    } catch (error) {
      settings = {};
    }

    const requestedBy = { email: normalizeEmail(user.email), name: user.full_name || user.email };
    const requestNote = String(body.note || '').trim();

    const record = await svc.QATestSignoff.create(
      buildSignoffRecord({ testCase, settings, approver, requestedBy, note: requestNote })
    );

    const origin = String(req.headers.get('X-Base44-App-Url') || DEFAULT_ORIGIN).replace(/\/+$/, '');
    const { subject, html } = buildSignoffEmail({ record, origin });

    let emailSentAt = '';
    let emailError = '';
    try {
      await sendEmailToEach(base44.asServiceRole, {
        to: approverEmail,
        subject,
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