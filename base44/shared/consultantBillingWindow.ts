// Determines whether a consultant is allowed to submit a commission invoice right now.
//
// Rule: Consultants may bill the office only on/before Monday of a pay week.
// Pay weeks are bi-weekly (Monday start), anchored to a configurable AppSettings
// key "consultant_billing_anchor_monday" (any pay-week Monday, YYYY-MM-DD).
// If unset, DEFAULT_ANCHOR is used — set the AppSettings value to flip parity.
//
// - Off week (the week before a pay week): billing open all week (prep period).
// - Pay week: billing open Monday, closed Tuesday–Sunday.
//
// All weekday math is done in America/Toronto local time so the Monday cutoff
// lines up with the Ontario workday regardless of UTC offset.

const SETTING_KEY = 'consultant_billing_anchor_monday';
const DEFAULT_ANCHOR = '2026-09-07'; // a known Monday — configure via AppSettings to set correct parity

function torontoParts(d: Date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = fmt.formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return {
    weekday: g('weekday'),
    year: Number(g('year')),
    month: Number(g('month')),
    day: Number(g('day')),
  };
}

function isoMondayOf(year: number, month: number, day: number): string {
  const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const d = new Date(`${dateStr}T12:00:00Z`); // noon UTC avoids any DST edge shift
  const dow = d.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = (dow + 6) % 7; // days back to this week's Monday
  const monday = new Date(d.getTime() - diffToMonday * 86400000);
  return monday.toISOString().slice(0, 10);
}

export async function getBillingWindowStatus(base44: any) {
  let anchor = DEFAULT_ANCHOR;
  try {
    const settings = await base44.asServiceRole.entities.AppSettings.filter({ key: SETTING_KEY });
    if (settings[0]?.value) anchor = String(settings[0].value).slice(0, 10);
  } catch (_) {
    // fall back to default anchor
  }

  const anchorDate = new Date(`${anchor}T12:00:00Z`);
  const { year, month, day, weekday } = torontoParts();
  const currentMonday = isoMondayOf(year, month, day);
  const currentMondayDate = new Date(`${currentMonday}T12:00:00Z`);
  const weeksDiff = Math.round((currentMondayDate.getTime() - anchorDate.getTime()) / (7 * 86400000));
  const isPayWeek = ((weeksDiff % 2) + 2) % 2 === 0;
  const isMonday = weekday === 'Mon';
  const allowed = !isPayWeek || isMonday;

  let nextAllowedDate: string | null = null;
  let reason = '';
  if (!allowed) {
    // Blocked Tuesday–Sunday of a pay week; billing reopens next Monday (off week).
    const nextMonday = new Date(currentMondayDate.getTime() + 7 * 86400000);
    nextAllowedDate = nextMonday.toISOString().slice(0, 10);
    reason = `Commission billing is closed for this pay week (the Monday deadline has passed). Billing reopens Monday, ${nextAllowedDate}.`;
  }

  return {
    allowed,
    reason,
    next_allowed_date: nextAllowedDate,
    is_pay_week: isPayWeek,
    is_monday: isMonday,
    weekday,
    anchor,
    current_monday: currentMonday,
  };
}