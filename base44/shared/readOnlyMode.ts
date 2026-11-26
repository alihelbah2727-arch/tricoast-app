const KEY = 'read_only_mode';

export interface ReadOnlyState {
  active: boolean;
  activated_at?: string | null;
  activated_by_email?: string | null;
  activated_by_name?: string | null;
  reason?: string;
}

// The routine "is read-only mode on?" check runs from every open tab on a timer.
// Each check used to read the settings row, so a room full of idle tabs kept
// spending the app-wide entity-read budget on an answer that only changes when
// an admin flips the switch. Callers that are just polling can ask for the
// cached answer; callers that gate a write still read fresh.
let cache: { value: ReadOnlyState; at: number } | null = null;

export function clearReadOnlyCache(): void {
  cache = null;
}

export async function getReadOnlyState(
  base44: any,
  opts: { cacheMs?: number } = {},
): Promise<ReadOnlyState> {
  const cacheMs = opts.cacheMs ?? 0;
  if (cacheMs > 0 && cache && Date.now() - cache.at < cacheMs) return cache.value;

  try {
    const records = await base44.asServiceRole.entities.SecuritySettings.filter({ setting_key: KEY });
    if (!records || records.length === 0) {
      cache = { value: { active: false }, at: Date.now() };
      return cache.value;
    }
    const parsed = JSON.parse(records[0].setting_value || '{}');
    const state: ReadOnlyState = {
      active: !!parsed.active,
      activated_at: parsed.activated_at || null,
      activated_by_email: parsed.activated_by_email || null,
      activated_by_name: parsed.activated_by_name || null,
      reason: parsed.reason || '',
    };
    cache = { value: state, at: Date.now() };
    return state;
  } catch (err) {
    // Fail open — a misread settings row should NOT silently lock out the system.
    // A failed read is never cached, so the next check tries again.
    return { active: false };
  }
}

export async function isReadOnlyModeActive(base44: any): Promise<boolean> {
  return (await getReadOnlyState(base44)).active === true;
}