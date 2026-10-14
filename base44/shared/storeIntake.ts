// Store intake controls — shared helper used by every lead-intake entry point
// (Home Depot JSON API, Home Depot XML API, parsed Outlook email).
//
// Toggles live on the StoreIntakeControl entity (one record per store number).
// Semantics: a store is PAUSED only when a control record exists for it with
// enabled=false. A store with no record is not restricted by this control and
// falls through to the Lead Type intake controls (existing behavior preserved).

// Returns true when the store is explicitly paused. Fails open (returns false)
// if the control store cannot be read so a read error never blocks intake.
export async function isStorePaused(base44: any, storeNumber: string | null | undefined): Promise<boolean> {
  const sn = storeNumber ? String(storeNumber).trim() : '';
  if (!sn) return false;
  try {
    const controls = await base44.asServiceRole.entities.StoreIntakeControl.filter({ store_number: sn });
    return (controls || []).some((c: any) => c && c.enabled === false);
  } catch (e) {
    console.log('[storeIntake] Could not load store intake controls, failing open:', (e as Error)?.message || e);
    return false;
  }
}