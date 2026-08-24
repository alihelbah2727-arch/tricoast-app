import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

// Lets the signed-in user switch their ACTIVE role to any role their admin has
// pre-approved on the Users table (User.available_roles). Validates against that
// allow-list so a user can never escalate themselves to a role the admin never
// granted. The new role is written via the service role; subsequent SDK calls
// (RLS checks, list/filter) read the user's role from the DB at request time, so
// the switch takes effect immediately (no re-login needed). The frontend hard
// reloads after this call so in-page caches and queries re-run under the new role.
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { role } = await req.json();
    if (!role || typeof role !== 'string') {
      return Response.json({ error: 'role is required' }, { status: 400 });
    }

    const availableRoles = Array.isArray(user.available_roles) ? user.available_roles : [];
    if (!availableRoles.includes(role)) {
      return Response.json({ error: 'You are not allowed to switch to that role' }, { status: 403 });
    }

    // Add the user's current (previous) role to available_roles so they can always
    // switch back. Without this, a consultant who switches to admin loses the
    // consultant option from available_roles and can never switch back.
    const updatedAvailableRoles = Array.from(new Set([...availableRoles, user.role]));
    const updated = await base44.asServiceRole.entities.User.update(user.id, {
      role,
      available_roles: updatedAvailableRoles,
    });

    return Response.json({ success: true, role: (updated && updated.role) ? updated.role : role });
  } catch (error) {
    console.error('switchActiveRole error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
}