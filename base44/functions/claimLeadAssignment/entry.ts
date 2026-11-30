import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { recordLeadAssignment } from '../../shared/leadAssignmentAudit.ts';

/**
 * Assigns a freshly created lead to its creator.
 *
 * Lead assignment is locked at the field level for sales consultants, so a lead
 * they create arrives unassigned and is claimed here instead — the caller may
 * only claim a lead they created themselves. Runs with the service role because
 * that is what bypasses the field lock.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { lead_id } = await req.json().catch(() => ({}));
    if (!lead_id) return Response.json({ error: 'lead_id is required' }, { status: 400 });

    const lead = await base44.asServiceRole.entities.Lead.get(lead_id).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!lead) return Response.json({ error: 'Lead not found' }, { status: 404 });

    const caller = String(user.email || '').trim().toLowerCase();
    if (!caller) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const creator = String(lead.created_by || '').trim().toLowerCase();
    if (creator && creator !== caller) {
      return Response.json({ error: 'A lead can only be claimed by the user who created it' }, { status: 403 });
    }

    const updated = await base44.asServiceRole.entities.Lead.update(lead_id, {
      assigned_to_email: user.email,
      assigned_to_name: user.full_name || user.email,
      assigned_at: new Date().toISOString(),
    });

    // Record the claim for accountability (no alert — the consultant took their own lead).
    try {
      await recordLeadAssignment(base44, {
        lead: updated || lead,
        oldEmail: lead.assigned_to_email || '',
        newEmail: user.email,
        newName: user.full_name || user.email,
        actorEmail: user.email,
        actorName: user.full_name || user.email,
        actorRole: user.role,
        source: 'Lead claim',
        notify: false,
      });
    } catch (auditErr) {
      console.log('Assignment audit failed:', (auditErr as Error).message);
    }

    return Response.json({
      assigned_to_email: updated?.assigned_to_email || user.email,
      assigned_to_name: updated?.assigned_to_name || user.full_name || user.email,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}