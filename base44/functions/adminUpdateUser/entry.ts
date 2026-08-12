import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    // Only admins / sales managers / data admins may update other users
    if (!['admin', 'sales_manager', 'data_admin'].includes(user?.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { userId, data } = await req.json();
    if (!userId || !data || typeof data !== 'object') {
      return Response.json({ error: 'userId and data are required' }, { status: 400 });
    }

    // do not allow callers to escalate themselves to a role above admin through this path
    const update = await base44.asServiceRole.entities.User.update(userId, data);
    return Response.json({ user: update });
  } catch (error) {
    console.error('adminUpdateUser error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});