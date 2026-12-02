import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { normalizeEmail } from '../../shared/qaEmail.ts';

/**
 * Records an admin's decision on a QA sign-off request.
 * Only an admin may decide; a request can be decided once.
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
    if (String(user.role || '').toLowerCase() !== 'admin') {
      return Response.json({ error: 'Only an admin can decide a QA sign-off.' }, { status: 403 });
    }

    let body = {};
    try {
      body = await req.json();
    } catch (error) {
      body = {};
    }

    const signoffId = body.signoff_id || body.signoffId;
    const decision = body.decision === 'Rejected' ? 'Rejected' : body.decision === 'Approved' ? 'Approved' : '';
    if (!signoffId) return Response.json({ error: 'signoff_id required' }, { status: 400 });
    if (!decision) return Response.json({ error: 'decision must be Approved or Rejected' }, { status: 400 });

    const svc = base44.asServiceRole.entities;

    let signoff = null;
    try {
      signoff = await svc.QATestSignoff.get(signoffId);
    } catch (error) {
      signoff = null;
    }
    if (!signoff) return Response.json({ error: 'Sign-off request not found' }, { status: 404 });
    if (signoff.status !== 'Pending') {
      return Response.json({ error: 'This sign-off has already been ' + String(signoff.status || '').toLowerCase() + '.' }, { status: 409 });
    }

    const updated = await svc.QATestSignoff.update(signoff.id, {
      status: decision,
      decision_notes: String(body.notes || '').trim(),
      decided_by_email: normalizeEmail(user.email),
      decided_by_name: user.full_name || user.email,
      decided_at: new Date().toISOString(),
    });

    return Response.json({ signoff: updated });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}