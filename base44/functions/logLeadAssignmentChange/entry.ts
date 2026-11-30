import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { recordLeadAssignment, ASSIGNMENT_AUDIT_ROLES } from '../../shared/leadAssignmentAudit.ts';

/**
 * Records an internal lead reassignment for accountability: writes the
 * LeadAssignmentLog entry and alerts admins, data admins and sales managers.
 *
 * Payload: { lead_id, old_rep_email, new_rep_email, source }
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const role = String(user.role || '').toLowerCase();
    if (!ASSIGNMENT_AUDIT_ROLES.includes(role)) {
      return Response.json({ error: 'Only managers and admins can reassign leads' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const leadId = body.lead_id;
    if (!leadId) return Response.json({ error: 'lead_id is required' }, { status: 400 });

    const lead = await base44.asServiceRole.entities.Lead.get(leadId)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!lead) return Response.json({ error: 'Lead not found' }, { status: 404 });

    // The lead has already been saved by the caller — only record the change
    // when the saved assignee still matches it, so a stale call landing after a
    // further reassignment can never write a wrong entry or a duplicate alert.
    const current = String(lead.assigned_to_email || '').trim().toLowerCase();
    const next = String(body.new_rep_email || '').trim().toLowerCase();
    if (current !== next) {
      return Response.json({ success: true, skipped: true, reason: 'assignee_changed' });
    }

    const result = await recordLeadAssignment(base44, {
      lead,
      oldEmail: body.old_rep_email || '',
      newEmail: lead.assigned_to_email || '',
      newName: lead.assigned_to_name || '',
      actorEmail: user.email,
      actorName: user.full_name || user.email,
      actorRole: user.role,
      source: body.source || 'Manual edit',
      notify: true,
    });

    return Response.json({ success: true, ...result });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}