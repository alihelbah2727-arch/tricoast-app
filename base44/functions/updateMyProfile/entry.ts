import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

// Updates the current user's own display name.
// full_name is the immutable auth-identity name, so the Profile "Display Name"
// field edits display_name instead — a built-in field the service-role entity
// update can persist. Scoped to the calling user's own record so no one can
// rename anyone else.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { display_name } = await req.json();
    if (typeof display_name !== 'string' || !display_name.trim()) {
      return Response.json({ error: 'display_name is required' }, { status: 400 });
    }

    const updated = await base44.asServiceRole.entities.User.update(user.id, {
      display_name: display_name.trim(),
    });

    return Response.json({ user: updated });
  } catch (error) {
    console.error('updateMyProfile error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}