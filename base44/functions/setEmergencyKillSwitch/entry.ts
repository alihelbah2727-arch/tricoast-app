import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { getKillSwitchState } from '../../shared/killSwitch.ts';

const KILL_SWITCH_KEY = 'emergency_kill_switch';

/**
 * Global Emergency Kill Switch controller.
 *
 *   invoke('setEmergencyKillSwitch', {})                      -> returns current state (any authenticated user)
 *   invoke('setEmergencyKillSwitch', { armed: true, reason }) -> arms  (admin only)
 *   invoke('setEmergencyKillSwitch', { armed: false })         -> release (admin only)
 *
 * State is persisted in the SecuritySettings row keyed by KILL_SWITCH_KEY
 * as a stringified JSON blob; every arm/release is written to SecurityAuditLog.
 */
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    // Read current state first — anyone authenticated can read.
    const currentState = await getKillSwitchState(base44);

    let body: any = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    // No arm/release requested → just return the current state.
    if (typeof body?.armed !== 'boolean') {
      return Response.json({ state: currentState });
    }

    // Arm/release — admin only.
    if (user.role !== 'admin') {
      return Response.json({ error: 'Forbidden — admin only' }, { status: 403 });
    }

    const armed: boolean = body.armed;
    const reason: string = (body.reason || '').toString().trim();

    const value = JSON.stringify({
      armed,
      armed_at: armed ? new Date().toISOString() : null,
      armed_by_email: armed ? user.email : null,
      armed_by_name: armed ? (user.full_name || user.email) : null,
      reason: armed ? reason : '',
    });

    const existing = await base44.asServiceRole.entities.SecuritySettings.filter({ setting_key: KILL_SWITCH_KEY });
    if (existing && existing.length > 0) {
      await base44.asServiceRole.entities.SecuritySettings.update(existing[0].id, {
        setting_value: value,
        last_updated_by_email: user.email,
      });
    } else {
      await base44.asServiceRole.entities.SecuritySettings.create({
        setting_key: KILL_SWITCH_KEY,
        setting_value: value,
        description: 'Global Emergency Kill Switch — when armed, halts outbound emails and lead automation.',
        last_updated_by_email: user.email,
      });
    }

    await base44.asServiceRole.entities.SecurityAuditLog.create({
      user_email: user.email,
      user_name: user.full_name || user.email,
      user_role: user.role,
      event_type: armed ? 'kill_switch_armed' : 'kill_switch_released',
      details: armed
        ? (reason ? `KILL SWITCH ARMED — reason: ${reason}` : 'KILL SWITCH ARMED')
        : 'KILL SWITCH RELEASED',
    });

    return Response.json({ success: true, state: await getKillSwitchState(base44) });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}