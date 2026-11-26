import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchAll, isAdmin, isItManager, isQaStaff, normalizeEmail, pageItems } from '../../shared/qaAccess.ts';
import { applyEvaluation } from '../../shared/releaseGate.ts';

/**
 * Evaluates the QA Release Gate for one release, or for every release when no
 * id is given, and records the result (criteria, counts, warnings, linked
 * GitHub commit) on each QARelease record. A standing approval is invalidated
 * here when the branch moved or the criteria stopped being met.
 *
 * Read-only towards business data: it only reads QA records and the GitHub
 * commit, and writes to QARelease.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!isQaStaff(user)) return Response.json({ error: 'Forbidden' }, { status: 403 });

    let body = {};
    try {
      body = await req.json();
    } catch (error) {
      body = {};
    }

    const svc = base44.asServiceRole.entities;
    const actor = { email: normalizeEmail(user.email), name: user.full_name || user.email || '' };
    const wanted = String(body.release_id || '').trim();

    let releases = [];
    if (wanted) {
      try {
        const release = await svc.QARelease.get(wanted);
        if (release) releases = [release];
      } catch (error) {
        return Response.json({ error: 'Release not found' }, { status: 404 });
      }
    } else {
      releases = pageItems(await svc.QARelease.filter({}, { sort: '-created_date', limit: 50 }));
    }

    // The test case list and the commit lookup are shared across releases, so
    // gating several releases costs one read and one GitHub call per branch.
    const casesRead = await fetchAll(svc.QATestCase, { archived: { $ne: true } }, '-created_date', 200, 4);
    const shared = { casesRead, commits: new Map() };

    const evaluated = [];
    const errors = [];
    for (let i = 0; i < releases.length; i += 1) {
      try {
        evaluated.push(await applyEvaluation(base44, releases[i], shared, actor));
      } catch (error) {
        errors.push({ id: releases[i].id, version: releases[i].version, error: error && error.message ? error.message : 'Evaluation failed.' });
      }
    }

    // The IT Manager list is private to an admin and the record's creator, so the
    // screen is told what this user may do instead of being handed the addresses.
    const canApprove = await isItManager(base44, user);
    const canManage = canApprove || isAdmin(user) || user.role === 'data_admin';

    return Response.json({
      releases: evaluated,
      errors,
      permissions: { can_approve: canApprove, can_manage: canManage },
      evaluated_at: new Date().toISOString(),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}