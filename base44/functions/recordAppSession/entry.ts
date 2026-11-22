import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

/**
 * Records which app build the signed-in user's current session is running.
 * Called once per app load (open or refresh). One row per user: the build token
 * and last_seen_at are overwritten each load, so the row always reflects the
 * build the user most recently loaded.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const appVersion = String(body.appVersion || '').trim();
    if (!appVersion) return Response.json({ error: 'appVersion is required' }, { status: 400 });

    const db = base44.asServiceRole.entities;
    const now = new Date().toISOString();
    const snapshot = {
      user_name: user.full_name || '',
      user_role: user.role || '',
      app_version: appVersion,
      app_host: String(body.appHost || '').trim(),
      last_seen_at: now,
    };

    const page = await db.AppSessionVersion.filter({ user_email: user.email }, { sort: '-last_seen_at', limit: 1 });
    const existing = (page?.items || [])[0];

    if (existing) {
      await db.AppSessionVersion.update(existing.id, snapshot);
      return Response.json({ ok: true, id: existing.id, created: false, version: appVersion });
    }

    const created = await db.AppSessionVersion.create({
      user_email: user.email,
      first_seen_at: now,
      ...snapshot,
    });
    return Response.json({ ok: true, id: created?.id, created: true, version: appVersion });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}