/**
 * Lead assignment accountability.
 *
 * Every write path that sets a lead's assigned rep calls recordLeadAssignment so
 * the change leaves a LeadAssignmentLog entry (who moved the lead from whom to
 * whom, and when) and — for an internal reassignment — an in-app alert for
 * admins, data admins and sales managers.
 *
 * An initial assignment (intake / claim) is logged but never alerts, so the
 * alerts stay a signal of ownership being moved between people.
 */

export const ASSIGNMENT_AUDIT_ROLES = ['admin', 'data_admin', 'sales_manager'];

function norm(v: any): string {
  return String(v ?? '').trim().toLowerCase();
}

export interface RecordLeadAssignmentArgs {
  lead: any;
  oldEmail?: string | null;
  oldName?: string | null;
  newEmail?: string | null;
  newName?: string | null;
  actorEmail?: string | null;
  actorName?: string | null;
  actorRole?: string | null;
  source?: string;
  notify?: boolean;
}

export async function recordLeadAssignment(base44: any, args: RecordLeadAssignmentArgs) {
  const lead = args.lead || {};
  const oldEmail = norm(args.oldEmail);
  const newEmail = norm(args.newEmail);

  if (!oldEmail && !newEmail) return { skipped: true, reason: 'no_assignee' };
  if (oldEmail === newEmail) return { skipped: true, reason: 'unchanged' };

  const changeType = oldEmail ? 'Reassignment' : 'Initial assignment';

  // Display names + alert recipients come from the same user list.
  const needsUsers = args.notify || !args.oldName || !args.newName;
  const users: any[] = needsUsers
    ? await base44.asServiceRole.entities.User.list().catch(() => [])
    : [];

  const nameFor = (email: string, given?: string | null): string => {
    const supplied = String(given || '').trim();
    if (supplied) return supplied;
    const match = users.find((u: any) => norm(u.email) === email);
    return match?.full_name || email;
  };

  const oldName = oldEmail ? nameFor(oldEmail, args.oldName) : '';
  const newName = newEmail ? nameFor(newEmail, args.newName) : '';

  const log = await base44.asServiceRole.entities.LeadAssignmentLog.create({
    lead_id: lead.id,
    lead_number: lead.lead_number || '',
    booking_id: lead.booking_id || '',
    customer_name: lead.customer_name || '',
    store_number: lead.store_number || '',
    old_rep_email: oldEmail,
    old_rep_name: oldName,
    new_rep_email: newEmail,
    new_rep_name: newName,
    actor_email: norm(args.actorEmail),
    actor_name: String(args.actorName || '').trim() || norm(args.actorEmail),
    actor_role: String(args.actorRole || '').trim(),
    change_type: changeType,
    source: args.source || 'Manual edit',
    changed_at: new Date().toISOString(),
  });

  let notified = 0;
  if (args.notify && changeType === 'Reassignment') {
    const actor = norm(args.actorEmail);
    const recipients = Array.from(new Set(
      users
        .filter((u: any) => ASSIGNMENT_AUDIT_ROLES.includes(String(u.role || '').toLowerCase()))
        .map((u: any) => norm(u.email))
        .filter((email: string) => !!email && email !== actor)
    ));
    if (recipients.length) {
      const actorLabel = String(args.actorName || '').trim() || actor || 'system';
      const message = `Lead reassigned: ${lead.customer_name || 'Lead'} — ${oldName || 'Unassigned'} → ${newName || 'Unassigned'} (by ${actorLabel})`;
      await base44.asServiceRole.entities.Notification.bulkCreate(
        recipients.map((email: string) => ({
          user_email: email,
          type: 'lead_reassigned',
          lead_id: lead.id,
          message,
        }))
      );
      notified = recipients.length;
    }
  }

  return { logged: true, change_type: changeType, notified, log_id: log?.id };
}