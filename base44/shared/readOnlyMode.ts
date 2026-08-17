const KEY = 'read_only_mode';

export interface ReadOnlyState {
  active: boolean;
  activated_at?: string | null;
  activated_by_email?: string | null;
  activated_by_name?: string | null;
  reason?: string;
}

export async function getReadOnlyState(base44: any): Promise<ReadOnlyState> {
  try {
    const records = await base44.asServiceRole.entities.SecuritySettings.filter({ setting_key: KEY });
    if (!records || records.length === 0) return { active: false };
    const parsed = JSON.parse(records[0].setting_value || '{}');
    return {
      active: !!parsed.active,
      activated_at: parsed.activated_at || null,
      activated_by_email: parsed.activated_by_email || null,
      activated_by_name: parsed.activated_by_name || null,
      reason: parsed.reason || '',
    };
  } catch (err) {
    // Fail open — a misread settings row should NOT silently lock out the system.
    return { active: false };
  }
}

export async function isReadOnlyModeActive(base44: any): Promise<boolean> {
  return (await getReadOnlyState(base44)).active === true;
}