// Bi-weekly pay-week rules for subcontractor invoicing.
// Pay week: Sun–Sat, every other week starting Sunday July 27, 2026.
const ANCHOR = new Date('2026-07-27T00:00:00');

export function isActivePayWeek(now = new Date()) {
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(now.getDate() - now.getDay());
  const msPerWeek = 7 * 24 * 60 * 60 * 1000;
  const weeksSinceAnchor = Math.round((weekStart - ANCHOR) / msPerWeek);
  return weeksSinceAnchor >= 0 && weeksSinceAnchor % 2 === 0;
}

// Returns null | 'weekend_reminder' | 'monday_warning'
export function getPayWeekAlert(now = new Date()) {
  if (!isActivePayWeek(now)) return null;
  const day = now.getDay();
  if (day === 6 || day === 0) return 'weekend_reminder';
  if (day === 1) {
    const past = now.getHours() > 23 || (now.getHours() === 23 && now.getMinutes() >= 59);
    return past ? null : 'monday_warning';
  }
  return null;
}

// True when it is an active pay week and Monday 11:59 PM has passed.
export function isPastCutoff(now = new Date()) {
  if (!isActivePayWeek(now)) return false;
  const day = now.getDay();
  if (day === 0) return false;
  if (day === 1) return now.getHours() > 23 || (now.getHours() === 23 && now.getMinutes() >= 59);
  return day >= 2 && day <= 5;
}