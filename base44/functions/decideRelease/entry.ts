import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchAll, isAdmin, isItManager, isQaStaff, normalizeEmail, pageItems } from '../../shared/qaAccess.ts';
import { OPEN_BUG_STATUSES, applyEvaluation, collectReleaseFacts, evaluateRelease } from '../../shared/releaseGate.ts';

/**
 * The write path of the QA Release Gate: release records, workflow retests,
 * documented High-severity exceptions and the IT Manager approval itself.
 * Authorization lives here so no screen can grant an approval or a waiver that
 * the IT Manager did not give. Approval records the QA sign-off only — it never
 * deploys or publishes the application.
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
    const now = new Date().toISOString();
    const action = String(body.action || '').trim();
    const releaseId = String(body.release_id || '').trim();

    const casesRead = await fetchAll(svc.QATestCase, { archived: { $ne: true } }, '-created_date', 200, 4);
    const shared = { casesRead, commits: new Map() };

    const loadRelease = async () => {
      if (!releaseId) return null;
      try {
        return await svc.QARelease.get(releaseId);
      } catch (error) {
        return null;
      }
    };

    const finish = async (working, factsOverride) => {
      const updated = await applyEvaluation(base44, working, shared, actor, factsOverride);
      return Response.json({ release: updated });
    };

    // ---------------------------------------------------------------- release record
    if (action === 'save_release') {
      if (!isAdmin(user) && !(await isItManager(base44, user))) {
        return Response.json({ error: 'Only an IT Manager or a data admin can manage release records.' }, { status: 403 });
      }
      const patch = {};
      ['version', 'build', 'environment', 'repo', 'branch', 'notes'].forEach((key) => {
        if (body[key] !== undefined && body[key] !== null) patch[key] = String(body[key]).trim();
      });

      const existing = await loadRelease();
      if (existing) {
        delete patch.version; // the version a release is gated against is fixed once created
        const saved = await svc.QARelease.update(existing.id, patch);
        return finish(saved || Object.assign({}, existing, patch));
      }
      if (!patch.version) return Response.json({ error: 'A release version is required.' }, { status: 400 });
      const duplicate = pageItems(await svc.QARelease.filter({ version: patch.version }, { limit: 1 }))[0];
      if (duplicate) return Response.json({ error: 'Release ' + patch.version + ' is already being gated.' }, { status: 409 });

      const created = await svc.QARelease.create(
        Object.assign(
          {
            environment: 'Staging',
            repo: 'tritech647/Tricoast-Os',
            branch: 'main',
            status: 'Blocked',
            criteria: [],
            blocking_reasons: [],
            warnings: [],
            counts: {},
            affected_workflows: [],
            exceptions: [],
            approval_count: 0,
            created_by_email: actor.email,
            created_by_name: actor.name,
            activity: [{ at: now, by: actor.email, by_name: actor.name, action: 'Release opened for gating', detail: patch.version }],
          },
          patch
        )
      );
      return finish(created);
    }

    // ---------------------------------------------------------------- approval
    if (action === 'approve') {
      if (!(await isItManager(base44, user))) {
        return Response.json({ error: 'Only an IT Manager can approve a release.' }, { status: 403 });
      }
      const release = await loadRelease();
      if (!release) return Response.json({ error: 'Release not found.' }, { status: 404 });

      const facts = await collectReleaseFacts(base44, release, shared);
      const result = evaluateRelease(facts, release, (release.exceptions || []).map((row) => row.bug_id));
      const failing = result.criteria.filter((row) => row.blocking && !row.satisfied);
      if (failing.length) {
        return Response.json(
          { error: 'This release cannot be approved while a blocking criterion fails.', blocking_reasons: failing.map((row) => row.label + ' — ' + row.detail) },
          { status: 409 }
        );
      }
      const commitSha = facts.commit ? facts.commit.full_sha : '';
      if (!commitSha) {
        return Response.json(
          { error: facts.commitError || 'The GitHub commit for this release could not be read, so the approval cannot be tied to the code.' },
          { status: 409 }
        );
      }

      const activity = (release.activity || []).slice();
      activity.push({
        at: now,
        by: actor.email,
        by_name: actor.name,
        action: 'Approved for release',
        detail: 'Commit ' + facts.commit.short_sha + ' on ' + (release.branch || 'main') + (result.warnings.length ? ' — with ' + result.warnings.length + ' warning(s) recorded' : ''),
      });
      const patch = {
        approved: true,
        approved_by: actor.email,
        approved_by_name: actor.name,
        approved_at: now,
        approved_commit_sha: commitSha,
        approval_count: (release.approval_count || 0) + 1,
        approval_invalidated_at: '',
        approval_invalidated_reason: '',
        activity,
      };
      const saved = await svc.QARelease.update(release.id, patch);
      return finish(saved || Object.assign({}, release, patch), facts);
    }

    if (action === 'revoke') {
      if (!(await isItManager(base44, user))) {
        return Response.json({ error: 'Only an IT Manager can withdraw an approval.' }, { status: 403 });
      }
      const release = await loadRelease();
      if (!release) return Response.json({ error: 'Release not found.' }, { status: 404 });
      const reason = String(body.reason || '').trim();
      const activity = (release.activity || []).slice();
      activity.push({ at: now, by: actor.email, by_name: actor.name, action: 'Approval withdrawn', detail: reason || 'Withdrawn by the IT Manager' });
      const patch = {
        approved: false,
        approval_invalidated_at: now,
        approval_invalidated_reason: reason ? 'Approval withdrawn — ' + reason : 'Approval withdrawn by the IT Manager.',
        activity,
      };
      const saved = await svc.QARelease.update(release.id, patch);
      return finish(saved || Object.assign({}, release, patch));
    }

    // ---------------------------------------------------------------- exceptions
    if (action === 'waive_bug' || action === 'remove_waiver') {
      if (!(await isItManager(base44, user))) {
        return Response.json({ error: 'Only an IT Manager can authorise or withdraw a High-severity exception.' }, { status: 403 });
      }
      const release = await loadRelease();
      if (!release) return Response.json({ error: 'Release not found.' }, { status: 404 });
      const exceptions = (release.exceptions || []).slice();
      const activity = (release.activity || []).slice();
      const bugId = String(body.bug_id || '').trim();
      if (!bugId) return Response.json({ error: 'Choose the bug this decision is about.' }, { status: 400 });

      const remaining = exceptions.filter((row) => String(row.bug_id) !== bugId);
      if (action === 'remove_waiver') {
        const removed = exceptions.find((row) => String(row.bug_id) === bugId);
        if (!removed) return Response.json({ error: 'That exception is no longer on this release.' }, { status: 404 });
        activity.push({ at: now, by: actor.email, by_name: actor.name, action: 'High-severity exception withdrawn', detail: removed.bug_ref || bugId });
        const patch = { exceptions: remaining, activity };
        const saved = await svc.QARelease.update(release.id, patch);
        return finish(saved || Object.assign({}, release, patch));
      }

      const reason = String(body.reason || '').trim();
      if (reason.length < 10) {
        return Response.json({ error: 'Document why this High bug is acceptable in this release (at least 10 characters).' }, { status: 400 });
      }
      let bug = null;
      try {
        bug = await svc.QABug.get(bugId);
      } catch (error) {
        bug = null;
      }
      if (!bug) return Response.json({ error: 'Bug not found.' }, { status: 404 });
      if (bug.severity === 'Critical') {
        return Response.json({ error: 'Critical bugs can never be waived — they must be fixed or closed.' }, { status: 400 });
      }
      if (bug.severity !== 'High') {
        return Response.json({ error: 'Only unresolved High-severity bugs need an exception.' }, { status: 400 });
      }
      if (OPEN_BUG_STATUSES.indexOf(String(bug.status)) === -1) {
        return Response.json({ error: 'That bug is already resolved or closed, so it needs no exception.' }, { status: 400 });
      }

      const entry = {
        bug_id: bugId,
        bug_ref: bug.bug_id || '',
        title: bug.title || '',
        severity: bug.severity,
        reason,
        waived_by: actor.email,
        waived_by_name: actor.name,
        waived_at: now,
        commit_sha: release.commit_sha || '',
      };
      activity.push({ at: now, by: actor.email, by_name: actor.name, action: 'High-severity exception authorised', detail: (bug.bug_id ? bug.bug_id + ' — ' : '') + reason });
      const patch = { exceptions: remaining.concat([entry]), activity };
      const saved = await svc.QARelease.update(release.id, patch);
      return finish(saved || Object.assign({}, release, patch));
    }

    // ---------------------------------------------------------------- affected workflows
    if (action === 'set_workflows' || action === 'mark_workflow') {
      const release = await loadRelease();
      if (!release) return Response.json({ error: 'Release not found.' }, { status: 404 });
      const current = (release.affected_workflows || []).slice();
      const activity = (release.activity || []).slice();
      let workflows = current;

      if (action === 'set_workflows') {
        const names = Array.isArray(body.workflows) ? body.workflows : [];
        const cleaned = [];
        names.forEach((value) => {
          const name = String(value || '').trim();
          if (!name) return;
          if (cleaned.some((row) => row.name.toLowerCase() === name.toLowerCase())) return;
          const previous = current.find((row) => String(row.name || '').toLowerCase() === name.toLowerCase());
          cleaned.push(previous || { name, retested: false, retested_by: '', retested_at: '', note: '' });
        });
        workflows = cleaned;
        const removed = current.filter((row) => !cleaned.some((item) => item.name.toLowerCase() === String(row.name || '').toLowerCase()));
        activity.push({
          at: now,
          by: actor.email,
          by_name: actor.name,
          action: 'Affected workflows updated',
          detail: cleaned.length + ' workflow(s)' + (removed.length ? ' — removed ' + removed.map((row) => row.name).join(', ') : ''),
        });
      } else {
        const name = String(body.name || '').trim();
        if (!name) return Response.json({ error: 'A workflow name is required.' }, { status: 400 });
        const retested = body.retested === false ? false : true;
        let matched = false;
        workflows = current.map((row) => {
          if (String(row.name || '').toLowerCase() !== name.toLowerCase()) return row;
          matched = true;
          return Object.assign({}, row, {
            retested,
            retested_by: retested ? actor.email : '',
            retested_at: retested ? now : '',
            note: body.note !== undefined ? String(body.note || '') : row.note || '',
          });
        });
        if (!matched) return Response.json({ error: 'That workflow is not on this release.' }, { status: 404 });
        activity.push({
          at: now,
          by: actor.email,
          by_name: actor.name,
          action: retested ? 'Workflow retested' : 'Workflow retest withdrawn',
          detail: name,
        });
      }

      const patch = { affected_workflows: workflows, activity };
      const saved = await svc.QARelease.update(release.id, patch);
      return finish(saved || Object.assign({}, release, patch));
    }

    return Response.json({ error: 'Unsupported action: ' + (action || '(none)') }, { status: 400 });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}