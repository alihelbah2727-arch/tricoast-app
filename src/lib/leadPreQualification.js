import { base44 } from '@/api/base44Client';
import { formatDateISO } from '@/lib/dateUtils';

/**
 * Logging a phone call is the qualifying touchpoint, so the lead's
 * pre-qualifying date is stamped with the day the call was logged.
 * An existing pre-qualifying date is never overwritten — it records when the
 * lead was first qualified.
 */
export async function markCallPreQualified(lead) {
  if (!lead?.id || lead.pre_qualifying_date) return false;
  const today = formatDateISO(new Date());
  if (!today) return false;
  await base44.entities.Lead.update(lead.id, { pre_qualifying_date: today });
  return true;
}