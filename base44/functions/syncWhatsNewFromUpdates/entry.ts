import { createClientFromRequest } from 'npm:@base44/sdk@0.8.43';
import { syncWhatsNewFromUpdateLogs } from '../../shared/whatsNewSync.ts';

// Publishes the latest software updates into the in-app "What's New" feed.
// Runs after an update email goes out, and on the daily What's New Auto Sync
// workflow, so the popover always reflects the most recent announcements.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const result = await syncWhatsNewFromUpdateLogs(base44.asServiceRole, {
      limit: Number(body?.limit) > 0 ? Number(body.limit) : 30,
    });
    return Response.json({ success: true, ...result });
  } catch (error) {
    console.error('What\'s New sync failed:', error?.response?.data || error?.message || error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}