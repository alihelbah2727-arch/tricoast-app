import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { getReadOnlyState, clearReadOnlyCache } from '../../shared/readOnlyMode.ts';

const KEY = 'read_only_mode';

/**
 * Global Read-Only Mode controller (analogous to setEmergencyKillSwitch).
 *
 *   invoke('setReadOnlyMode', {})                       -> returns current state (any authenticated user)
 *   invoke('setReadOnlyMode', { active: true, reason }) -> enables  (admin only)
 *   invoke('setReadOnlyMode', { active: false })        -> disables   (admin only)
 *
 * State is persisted in the SecuritySettings row keyed by KEY as a stringified
 * JSON blob; every enable/disable is written to SecurityAuditLog. The frontend
 * wraps the base44 entities namespace with a Proxy that throws on write
 * operations (create/update/delete + bulk variants) when active.
 */
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    // Routine polling: serve a one-minute cached answer so a room full of open
    // tabs costs a handful of settings reads a minute instead of one per tab.
    const currentState = await getReadOnlyState(base44, { cacheMs: 60_000 });

    let body: any = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    // Reading the current state is the routine poll every signed-in page makes,
    // so it must answer even when the caller's session has lapsed — otherwise a
    // stale tab turns a harmless check into a server error.
    if (typeof body?.active !== 'boolean') {
      return Response.json({ state: currentState });
    }

    // Only switching the mode needs an identified caller.
    let user: any = null;
    try {
      user = await base44.auth.me();
    } catch {
      user = null;
    }
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    if (user.role !== 'admin') {
      return Response.json({ error: 'Forbidden — admin only' }, { status: 403 });
    }

    const active: boolean = body.active;
    const reason: string = (body.reason || '').toString().trim();

    const value = JSON.stringify({
      active,
      activated_at: active ? new Date().toISOString() : null,
      activated_by_email: active ? user.email : null,
      activated_by_name: active ? (user.full_name || user.email) : null,
      reason: active ? reason : '',
    });

    const existing = await base44.asServiceRole.entities.SecuritySettings.filter({ setting_key: KEY });
    if (existing && existing.length > 0) {
      await base44.asServiceRole.entities.SecuritySettings.update(existing[0].id, {
        setting_value: value,
        last_updated_by_email: user.email,
      });
    } else {
      await base44.asServiceRole.entities.SecuritySettings.create({
        setting_key: KEY,
        setting_value: value,
        description: 'Read-Only Mode — when active, suspends all create/update/delete actions across the system.',
        last_updated_by_email: user.email,
      });
    }

    await base44.asServiceRole.entities.SecurityAuditLog.create({
      user_email: user.email,
      user_name: user.full_name || user.email,
      user_role: user.role,
      event_type: active ? 'read_only_enabled' : 'read_only_disabled',
      details: active
        ? (reason ? `READ-ONLY MODE ENABLED — reason: ${reason}` : 'READ-ONLY MODE ENABLED')
        : 'READ-ONLY MODE DISABLED',
    });

    // A real switch must never be masked by the polling cache.
    clearReadOnlyCache();
    return Response.json({ success: true, state: await getReadOnlyState(base44) });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}