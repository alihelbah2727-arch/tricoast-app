import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    // No usable session (an app preview, or a tab whose session expired) is a
    // "not signed in" answer, not a server failure. The identity lookup throws in
    // that case, and the catch-all below turned it into a 500 that every dashboard
    // reading the directory reported as a broken function.
    let user = null;
    try {
      user = await base44.auth.me();
    } catch (_) {
      user = null;
    }
    if (!user?.email) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Any authenticated user can fetch the workspace directory — it powers the
    // @mention picker in comments & activity logs, so every role needs it.
    const users = await base44.asServiceRole.entities.User.list('-created_date', 200);
    return Response.json({
      users: users.map(u => ({ ...u })),
    });
  } catch (error) {
    console.error('listAllUsers error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});