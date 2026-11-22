import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Delete the calling user's own account record using the service role so
    // built-in User RLS (which normally blocks non-admin deletes) is bypassed.
    await base44.asServiceRole.entities.User.delete(user.id);

    return Response.json({ success: true });
  } catch (error) {
    console.error('deleteMyAccount error:', error);
    return Response.json({ error: error?.message || 'Failed to delete account' }, { status: 500 });
  }
});