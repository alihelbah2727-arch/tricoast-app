import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!['admin', 'sales_manager', 'data_admin'].includes(user?.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const users = await base44.asServiceRole.entities.User.list('-created_date', 200);
    return Response.json({ users });
  } catch (error) {
    console.error('listAllUsers error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});