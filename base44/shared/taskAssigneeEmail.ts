// Shared helpers for Gantt task notification functions.
// Resolves an email recipient list for a ScheduleTask assignee and formats dates.

export function formatDateShort(d) {
  if (!d) return '—';
  try {
    const dt = new Date(String(d).slice(0, 10) + 'T00:00:00');
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return String(d);
  }
}

export function dateStr(daysFromNow = 0) {
  const d = new Date();
  if (daysFromNow) d.setDate(d.getDate() + daysFromNow);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Resolves emails for an assignee: Subcontractor company contacts first, then
// app Users whose full_name or email matches the assigned name. Returns unique list.
export async function resolveAssigneeEmails(base44Service, assignedName) {
  if (!assignedName) return { subcontractor: null, emails: [] };
  const name = String(assignedName).toLowerCase().trim();
  const emailSet = new Set();
  let subcontractor = null;

  // 1. Subcontractor directory (match by company name)
  try {
    const subs = await base44Service.entities.Subcontractor.filter(
      { name: assignedName },
      '-updated_date',
      10
    );
    subcontractor = subs && subs[0] ? subs[0] : null;
  } catch {}
  if (subcontractor && Array.isArray(subcontractor.contacts)) {
    subcontractor.contacts.forEach((c) => {
      if (c && c.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email)) emailSet.add(c.email);
    });
  }

  // 2. App users whose full_name or email matches the assigned name
  try {
    const users = await base44Service.entities.User.list('-updated_date', 500);
    users.forEach((u) => {
      const fn = (u.full_name || '').toLowerCase().trim();
      const em = (u.email || '').toLowerCase().trim();
      if ((fn && fn === name) || (em && em === name)) {
        if (u.email) emailSet.add(u.email);
      }
    });
  } catch {}

  return { subcontractor, emails: Array.from(emailSet) };
}