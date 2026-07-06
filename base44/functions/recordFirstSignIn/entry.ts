import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();

  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Only set first_sign_in_date if not already set
  if (!user.first_sign_in_date) {
    await base44.auth.updateMe({ first_sign_in_date: new Date().toISOString() });
  }

  return Response.json({ success: true });
});