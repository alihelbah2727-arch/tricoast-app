import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { fetchPublishedBuild, isPublishedHost } from '../../shared/publishedVersion.ts';

async function readAllSessions(db) {
  const rows = [];
  let cursor = null;
  for (let page = 0; page < 20; page += 1) {
    const result = await db.AppSessionVersion.list({ sort: '-last_seen_at', limit: 500, cursor });
    rows.push(...(result?.items || []));
    if (!result?.has_more || !result?.next_cursor) break;
    cursor = result.next_cursor;
  }
  return rows;
}

/**
 * Admin-only: compares every user's recorded session build against the build
 * that is live right now and returns who has not refreshed onto it yet.
 * state 'behind' = a recorded session on an older build, 'never' = no session
 * recorded on the live app at all.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const db = base44.asServiceRole.entities;
    const [published, sessions, users] = await Promise.all([
      fetchPublishedBuild(),
      readAllSessions(db),
      db.User.list(),
    ]);

    // Latest live-app session per user. Preview/editor sessions are dropped so a
    // build that is not the published one never marks anyone as out of date.
    const latestByUser = new Map();
    sessions.forEach((session) => {
      const email = String(session?.user_email || '').toLowerCase();
      if (!email || !isPublishedHost(session?.app_host)) return;
      const seen = String(session.last_seen_at || '');
      const current = latestByUser.get(email);
      if (!current || seen > String(current.last_seen_at || '')) latestByUser.set(email, session);
    });

    const allUsers = (users || []).filter((u) => u && u.email);

    if (!published?.version) {
      return Response.json({
        publishedVersion: null,
        checkedAt: new Date().toISOString(),
        counts: { total: allUsers.length, upToDate: 0, pending: 0, never: 0 },
        pending: [],
      });
    }

    const pending = [];
    let upToDate = 0;

    allUsers.forEach((u) => {
      const session = latestByUser.get(u.email.toLowerCase());
      const base = {
        name: u.full_name || u.email,
        email: u.email,
        role: u.role || 'user',
        lastSeenVersion: session?.app_version || null,
        lastSeenAt: session?.last_seen_at || null,
      };
      if (session && session.app_version === published.version) {
        upToDate += 1;
        return;
      }
      pending.push({ ...base, state: session ? 'behind' : 'never' });
    });

    pending.sort((a, b) => {
      if (a.state !== b.state) return a.state === 'behind' ? -1 : 1;
      return String(a.lastSeenAt || '') < String(b.lastSeenAt || '') ? -1 : 1;
    });

    return Response.json({
      publishedVersion: published.version,
      publishedSite: published.origin,
      checkedAt: new Date().toISOString(),
      counts: {
        total: allUsers.length,
        upToDate,
        pending: pending.length,
        never: pending.filter((row) => row.state === 'never').length,
      },
      pending,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}