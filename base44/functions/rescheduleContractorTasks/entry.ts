import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

const STAFF_ROLES = ['admin', 'scheduling', 'project_manager', 'senior_project_manager', 'operations_manager'];

/**
 * Saves new dates for Gantt tasks dragged on the dashboard.
 * Staff may move any task; a subcontractor may only move tasks assigned to them.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const changes = Array.isArray(body.tasks)
      ? body.tasks.filter((t) => t && t.id && t.start_date)
      : [];
    if (!changes.length) return Response.json({ error: 'tasks is required' }, { status: 400 });

    const svc = base44.asServiceRole;

    let allowedNames = null;
    if (!STAFF_ROLES.includes(user.role)) {
      const subs = await svc.entities.Subcontractor.list('-updated_date', 500);
      const mine = (subs || []).filter(
        (s) =>
          s.name === user.full_name ||
          s.installer_email === user.email ||
          (s.installers || []).some((i) => i.email === user.email) ||
          (s.contacts || []).some((c) => c.email === user.email)
      );
      allowedNames = new Set(mine.map((s) => (s.name || '').toLowerCase()).filter(Boolean));
      if (!allowedNames.size) {
        return Response.json({ error: 'No subcontractor record is linked to your account' }, { status: 403 });
      }
    }

    let updated = 0;
    for (const change of changes) {
      const task = await svc.entities.ScheduleTask.get(change.id).catch((e) =>
        e.status === 404 ? null : Promise.reject(e)
      );
      if (!task) continue;
      if (allowedNames && !allowedNames.has((task.assigned_contractor_name || '').toLowerCase())) continue;

      const patch = { start_date: change.start_date };
      if (change.end_date) patch.end_date = change.end_date;
      await svc.entities.ScheduleTask.update(change.id, patch);
      updated++;
    }

    return Response.json({ updated });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}