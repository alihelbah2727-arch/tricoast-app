/**
 * Global Emergency Kill Switch.
 *
 * Backed by a single SecuritySettings record keyed `emergency_kill_switch`,
 * holding a stringified JSON blob: { armed, armed_at, armed_by_email,
 * armed_by_name, reason }.
 *
 * Automated backend functions SHOULD consult `isKillSwitchArmed(base44)` at
 * the top of their handler and early-return when armed. The two highest-
 * leverage chokepoints (sendEmail + pollOutlookInboxForLeads) are already
 * wired; add it to any other function you want the kill switch to halt.
 */
const KILL_SWITCH_KEY = 'emergency_kill_switch';

export interface KillSwitchState {
  armed: boolean;
  armed_at?: string | null;
  armed_by_email?: string | null;
  armed_by_name?: string | null;
  reason?: string;
}

export async function getKillSwitchState(base44: any): Promise<KillSwitchState> {
  try {
    const records = await base44.asServiceRole.entities.SecuritySettings.filter({ setting_key: KILL_SWITCH_KEY });
    if (!records || records.length === 0) return { armed: false };
    const raw = records[0].setting_value || '{}';
    const parsed = JSON.parse(raw);
    return {
      armed: !!parsed.armed,
      armed_at: parsed.armed_at || null,
      armed_by_email: parsed.armed_by_email || null,
      armed_by_name: parsed.armed_by_name || null,
      reason: parsed.reason || '',
    };
  } catch (err) {
    // Fail open — a misread settings row should NOT silently halt the system.
    return { armed: false };
  }
}

export async function isKillSwitchArmed(base44: any): Promise<boolean> {
  const state = await getKillSwitchState(base44);
  return state.armed === true;
}