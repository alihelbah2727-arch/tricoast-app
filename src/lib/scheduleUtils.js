// Workday-aware construction-schedule math.
// Workdays are Monday–Friday. Dates are local-midnight yyyy-mm-dd strings.
// Holidays are ignored — admins can move tasks afterward.

export function isWorkday(d) {
  const day = d.getDay();
  return day !== 0 && day !== 6;
}

export function nextWorkday(d) {
  const r = new Date(d);
  r.setDate(r.getDate() + 1);
  while (!isWorkday(r)) r.setDate(r.getDate() + 1);
  return r;
}

export function toWorkday(d) {
  const r = new Date(d);
  while (!isWorkday(r)) r.setDate(r.getDate() + 1);
  return r;
}

export function addWorkdays(d, n) {
  const r = new Date(d);
  let added = 0;
  while (added < n) {
    r.setDate(r.getDate() + 1);
    if (isWorkday(r)) added++;
  }
  return r;
}

export function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDate(s) {
  return new Date(`${s}T00:00:00`);
}

export function countWorkdays(startStr, endStr) {
  const start = parseDate(startStr);
  const end = parseDate(endStr);
  if (end < start) return 0;
  let count = 0;
  const cur = new Date(start);
  while (cur <= end) {
    if (isWorkday(cur)) count++;
    cur.setDate(cur.getDate() + 1);
  }
  return count;
}

export function formatRange(startStr, endStr) {
  if (!startStr || !endStr) return '—';
  const s = new Date(startStr + 'T00:00:00');
  const e = new Date(endStr + 'T00:00:00');
  const opts = { month: 'short', day: 'numeric' };
  if (s.toDateString() === e.toDateString()) return s.toLocaleDateString(undefined, opts);
  return `${s.toLocaleDateString(undefined, opts)} → ${e.toLocaleDateString(undefined, opts)}`;
}

// Compute start/end workday dates for every task using its dependencies.
export function generateSchedule(tasks, startDateStr) {
  const startDate = toWorkday(parseDate(startDateStr));
  const computed = {};

  for (let pass = 0; pass < tasks.length + 1; pass++) {
    let progressed = false;
    for (const t of tasks) {
      if (computed[t.task_id]) continue;
      const deps = t.depends_on || [];
      if (!deps.every((dep) => computed[dep])) continue;

      let taskStart;
      if (deps.length === 0) {
        taskStart = new Date(startDate);
      } else {
        const latestEnd = deps.reduce((max, dep) => {
          const e = computed[dep].end;
          return !max || e > max ? e : max;
        }, null);
        if (t.same_day_with_prev) taskStart = toWorkday(latestEnd);
        else taskStart = nextWorkday(latestEnd);
      }
      const end = addWorkdays(taskStart, Math.max(1, t.duration_days || 1) - 1);
      computed[t.task_id] = { start: taskStart, end };
      progressed = true;
    }
    if (!progressed) break;
  }

  return tasks.map((t) => ({
    ...t,
    start_date: computed[t.task_id] ? formatDate(computed[t.task_id].start) : null,
    end_date: computed[t.task_id] ? formatDate(computed[t.task_id].end) : null,
  }));
}

// After moving one task (its dates were edited), reschedule its downstream dependents.
export function rescheduleDownstream(tasks, movedTaskId) {
  const taskMap = {};
  tasks.forEach((t) => (taskMap[t.task_id] = { ...t }));

  const downstream = new Set();
  const queue = [movedTaskId];
  while (queue.length) {
    const cur = queue.shift();
    tasks.forEach((t) => {
      if ((t.depends_on || []).includes(cur) && !downstream.has(t.task_id)) {
        downstream.add(t.task_id);
        queue.push(t.task_id);
      }
    });
  }

  for (let pass = 0; pass < tasks.length + 1; pass++) {
    let progressed = false;
    for (const t of tasks) {
      if (!downstream.has(t.task_id)) continue;
      const cur = taskMap[t.task_id];
      const deps = t.depends_on || [];
      if (!deps.every((dep) => taskMap[dep] && taskMap[dep].start_date && taskMap[dep].end_date)) continue;

      let taskStart;
      if (deps.length === 0) {
        taskStart = toWorkday(parseDate(cur.start_date));
      } else {
        const latestEnd = deps.reduce((max, dep) => {
          const e = parseDate(taskMap[dep].end_date);
          return !max || e > max ? e : max;
        }, null);
        if (t.same_day_with_prev) taskStart = toWorkday(latestEnd);
        else taskStart = nextWorkday(latestEnd);
      }
      const end = addWorkdays(taskStart, Math.max(1, t.duration_days || 1) - 1);
      const newStart = formatDate(taskStart);
      const newEnd = formatDate(end);
      if (newStart !== cur.start_date || newEnd !== cur.end_date) {
        taskMap[t.task_id] = { ...cur, start_date: newStart, end_date: newEnd };
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  return tasks.map((t) => taskMap[t.task_id]);
}

export const STATUS_STYLES = {
  'Not Started': 'bg-slate-100 text-slate-600 border-slate-200',
  'In Progress': 'bg-blue-100 text-blue-700 border-blue-200',
  Completed: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  Delayed: 'bg-red-100 text-red-700 border-red-200',
};

export const TRADE_STYLES = {
  General: 'bg-slate-100 text-slate-700',
  Labour: 'bg-amber-100 text-amber-700',
  Plumbing: 'bg-blue-100 text-blue-700',
  Electrical: 'bg-yellow-100 text-yellow-700',
  HVAC: 'bg-cyan-100 text-cyan-700',
  Tile: 'bg-purple-100 text-purple-700',
  Carpentry: 'bg-orange-100 text-orange-700',
  'Project Start': 'bg-slate-200 text-slate-700',
};

export const STATUS_VALUES = ['Not Started', 'In Progress', 'Completed', 'Delayed'];

export const TRADES = ['General', 'Labour', 'Plumbing', 'Electrical', 'HVAC', 'Tile', 'Carpentry'];

export const RENOVATION_TYPES = [
  '3PC Bathroom',
  '4 Piece Bathroom',
  'Powder Room',
  'Basement Bath New Build',
  'Full Kitchen Renovation',
  'Home Renos',
  'Miscellaneous Fees',
  'Tub to Shower Conversion',
  'Tile Install',
];