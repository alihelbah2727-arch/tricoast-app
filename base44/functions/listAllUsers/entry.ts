import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user?.email) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Any authenticated user can fetch the workspace directory — it powers the
    // @mention picker in comments & activity logs, so every role needs it.
    const users = await base44.asServiceRole.entities.User.list('-created_date', 200);
    return Response.json({
      users: users.map(u => ({ email: u.email, full_name: u.full_name, role: u.role })),
    });
  } catch (error) {
    console.error('listAllUsers error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});