import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { sanitizeUserUpdate } from '../../shared/userUpdateGuard.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // Who is calling decides what may be changed, so the caller must be a
    // signed-in user — never an anonymous request.
    const user = await base44.auth.me().catch(() => null);
    if (!user) {
      return Response.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { userId, data } = await req.json();
    if (!userId) {
      return Response.json({ error: 'userId is required' }, { status: 400 });
    }

    // This write runs with service-role privileges, so the platform's own User
    // permission check is bypassed: the allow-list below is what stops a
    // manager from granting roles or changing pay and approval flags.
    const allowed = sanitizeUserUpdate(user.role, data);
    if (!allowed.ok) {
      return Response.json({ error: allowed.error }, { status: allowed.status });
    }

    const update = await base44.asServiceRole.entities.User.update(userId, allowed.update);
    return Response.json({ user: update });
  } catch (error) {
    console.error('adminUpdateUser error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});