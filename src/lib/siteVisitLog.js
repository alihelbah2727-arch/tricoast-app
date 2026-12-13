// New UI: every time a lead's site visit date is set, moved or removed, an entry is added
// to the lead's Activity. A lead holds only one site visit date, so before this an earlier
// visit was simply overwritten and lost.
import { format } from 'date-fns';
import { base44 } from '@/api/base44Client';

const day = (v) => (v ? String(v).slice(0, 10) : '');
const nice = (v) => {
  const d = new Date(`${day(v)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? day(v) : format(d, 'EEE, MMM d, yyyy');
};

/** What the entry says, or '' when nothing changed. */
export function siteVisitChangeTitle(previous, next) {
  const a = day(previous), b = day(next);
  if (a === b) return '';
  if (!a) return `Site visit booked for ${nice(b)}`;
  if (!b) return `Site visit date removed (was ${nice(a)})`;
  return `Site visit moved from ${nice(a)} to ${nice(b)}`;
}

/**
 * Adds the Activity entry. Never throws: failing to write the log must not undo the
 * date change the person just made.
 * @returns {Promise<boolean>} whether an entry was written
 */
export async function logSiteVisitChange({ leadId, previous, next, user }) {
  const title = siteVisitChangeTitle(previous, next);
  if (!leadId || !title) return false;
  try {
    await base44.entities.LeadActivity.create({
      type: 'site_visit',
      lead_id: leadId,
      title,
      appointment_date: day(next) || null,
      notes: '',
      actor_email: user?.email || '',
      actor_name: user?.full_name || user?.email || '',
    });
    return true;
  } catch (err) {
    console.warn('Could not log the site visit change:', err?.message || err);
    return false;
  }
}

/**
 * The different days a site visit is known to have been set for on this lead: from the
 * Activity entries above, and (for leads older than those entries) from the date each
 * quote copied when it was written, plus the lead's current date.
 */
export function siteVisitDays(lead, activities = [], quotes = []) {
  const days = new Set();
  if (lead?.site_visit_date) days.add(day(lead.site_visit_date));
  for (const q of quotes) if (q.site_visit_date && !['Cancelled', 'Merged'].includes(q.status)) days.add(day(q.site_visit_date));
  for (const a of activities) if (a.type === 'site_visit' && a.appointment_date) days.add(day(a.appointment_date));
  return [...days].filter(Boolean).sort();
}
