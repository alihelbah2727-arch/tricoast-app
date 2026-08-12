// Reusable Bathroom Renovation construction scheduling template.
// Tasks are defined once here; dates derive from a chosen Project Start Date.

export const BATHROOM_RENOVATION_TEMPLATE = [
  { name: 'Project Start',            trade: 'General',   role: 'Planning',  duration: 1, dependsOn: [],                                                              milestone: true,  parallel: false },
  { name: 'Demo',                      trade: 'General',   role: 'Labour',    duration: 1, dependsOn: ['Project Start'],                                                milestone: false, parallel: false },
  { name: 'Electrical Rough-In',       trade: 'Electrical', role: 'Electrical', duration: 1, dependsOn: ['Demo'],                                                       milestone: false, parallel: true  },
  { name: 'Garbage Pickup',           trade: 'General',   role: 'General',   duration: 1, dependsOn: ['Demo'],                                                        milestone: false, parallel: true  },
  { name: 'Plumbing Rough-In',        trade: 'Plumbing',  role: 'Plumbing',  duration: 1, dependsOn: ['Demo'],                                                        milestone: false, parallel: true  },
  { name: 'Rebuild',                  trade: 'General',   role: 'Labour',    duration: 4, dependsOn: ['Electrical Rough-In', 'Plumbing Rough-In'],                     milestone: false, parallel: false },
  { name: 'Calculate Final Payment',  trade: 'Finance',   role: 'Finance',   duration: 1, dependsOn: ['Rebuild'],                                                     milestone: true,  parallel: false },
  { name: 'Electrical Finishing',     trade: 'Electrical', role: 'Electrical', duration: 1, dependsOn: ['Rebuild'],                                                  milestone: false, parallel: true  },
  { name: 'Plumbing Finishing',       trade: 'Plumbing',  role: 'Plumbing',  duration: 1, dependsOn: ['Rebuild'],                                                    milestone: false, parallel: true  },
  { name: 'Final Inspection',         trade: 'General',   role: 'General',   duration: 1, dependsOn: ['Electrical Finishing', 'Plumbing Finishing'],                 milestone: false, parallel: false },
  { name: 'Final Payment / Closeout', trade: 'Finance',   role: 'Finance',   duration: 1, dependsOn: ['Final Inspection'],                                           milestone: true,  parallel: false },
];

export function isWorkday(d) {
  const dow = d.getDay();
  return dow !== 0 && dow !== 6;
}

export function toWorkday(d) {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  while (!isWorkday(r)) r.setDate(r.getDate() + 1);
  return r;
}

export function addWorkdays(start, days) {
  const d = toWorkday(start);
  let added = 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    if (isWorkday(d)) added++;
  }
  return d;
}

export function fmtDate(d) {
  if (!d) return '';
  const x = d instanceof Date ? d : new Date(d);
  const y = x.getFullYear();
  const m = String(x.getMonth() + 1).padStart(2, '0');
  const day = String(x.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDate(s) {
  if (!s) return null;
  if (s instanceof Date) return new Date(s);
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, m - 1, d);
}

// Generate a fresh schedule from the template, anchored to a project start date.
export function generateSchedule(template, projectStartDate) {
  const anchor = toWorkday(parseDate(projectStartDate) || new Date());
  const tasks = template.map((t, i) => ({
    ...t,
    order: i + 1,
    start_date: null,
    end_date: null,
    manualStart: '',
  }));
  const byName = {};
  tasks.forEach(t => { byName[t.name] = t; });

  const compute = (t) => {
    if (t.start_date) return;
    if (!t.dependsOn || t.dependsOn.length === 0) {
      t.start_date = new Date(anchor);
    } else {
      t.dependsOn.forEach(dn => { if (byName[dn]) compute(byName[dn]); });
      let maxEnd = null;
      t.dependsOn.forEach(dn => {
        const dep = byName[dn];
        if (dep && dep.end_date && (!maxEnd || dep.end_date > maxEnd)) maxEnd = new Date(dep.end_date);
      });
      if (maxEnd) {
        const after = new Date(maxEnd);
        after.setDate(after.getDate() + 1);
        t.start_date = toWorkday(after);
      } else {
        t.start_date = new Date(anchor);
      }
    }
    t.end_date = addWorkdays(t.start_date, Math.max(1, t.duration) - 1);
  };

  tasks.forEach(compute);
  return tasks;
}

// Recompute all task start/end dates after an edit (duration or manual start override).
// Tasks with a manualStart keep that start; others derive from their dependencies'
// end dates — so delaying a task automatically pushes its dependents later.
export function recalcSchedule(tasks) {
  const byName = {};
  tasks.forEach(t => { byName[t.name] = t; });
  const done = new Set();
  const compute = (t) => {
    if (done.has(t.name)) return;
    if (t.dependsOn && t.dependsOn.length) {
      t.dependsOn.forEach(dn => { if (byName[dn]) compute(byName[dn]); });
      let maxEnd = null;
      t.dependsOn.forEach(dn => {
        const dep = byName[dn];
        if (dep && dep.end_date) {
          const e = dep.end_date instanceof Date ? dep.end_date : parseDate(dep.end_date);
          if (e && (!maxEnd || e > maxEnd)) maxEnd = new Date(e);
        }
      });
      if (t.manualStart) {
        t.start_date = toWorkday(parseDate(t.manualStart));
      } else if (maxEnd) {
        const after = new Date(maxEnd);
        after.setDate(after.getDate() + 1);
        t.start_date = toWorkday(after);
      }
    } else {
      t.start_date = t.manualStart ? toWorkday(parseDate(t.manualStart)) : new Date(t.start_date || new Date());
    }
    t.end_date = addWorkdays(t.start_date, Math.max(1, t.duration) - 1);
    done.add(t.name);
  };
  tasks.forEach(compute);
  return tasks;
}