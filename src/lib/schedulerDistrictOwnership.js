// Shared ownership rule for the Scheduling role: a sold job belongs to the
// scheduling coordinator whose assigned_districts contains the job's district
// (falling back to the district of the job's store). Jobs with no matching
// scheduler stay in the unassigned team backlog.
import { computeArchivedSet } from '@/lib/jobArchived';

const norm = (v) => String(v ?? '').trim().toLowerCase();

// Active = sold, not archived (paid in full, or hidden from scheduling),
// not deactivated. This is scheduling workload, so a manual Scheduling Hub
// archive counts here (includeManual: true).
export function getActiveSoldQuotes(soldQuotes = [], quoteReports = []) {
  const archived = computeArchivedSet(soldQuotes, quoteReports, { includeManual: true });
  return soldQuotes.filter(q => q.is_active !== false && !q.is_deleted && !archived.has(q.id));
}

export function buildDistrictByStore(storeCatalog = []) {
  const m = {};
  storeCatalog.forEach(s => { if (s.store_number && s.district) m[String(s.store_number)] = norm(s.district); });
  return m;
}

// district (normalized) -> { email, name }
export function buildSchedulerByDistrict(users = []) {
  const m = {};
  users.forEach(u => {
    if (norm(u.role) !== 'scheduling') return;
    const districts = Array.isArray(u.assigned_districts) ? u.assigned_districts : (u.data?.assigned_districts || []);
    districts.forEach(d => {
      const key = norm(d);
      if (key && !m[key]) m[key] = { email: norm(u.email), name: u.full_name || u.email };
    });
  });
  return m;
}

// Returns { groups: [{ key, name, jobs }], backlog: [] } — each job lands in at most one group.
export function groupJobsBySchedulerDistrict(quotes = [], users = [], districtByStore = {}) {
  const schedulerByDistrict = buildSchedulerByDistrict(users);
  const groups = {};
  const backlog = [];
  quotes.forEach(q => {
    const district = norm(q.district) || districtByStore[String(q.store_number)] || '';
    const owner = district ? schedulerByDistrict[district] : null;
    if (!owner) { backlog.push(q); return; }
    if (!groups[owner.email]) groups[owner.email] = { key: owner.email, name: owner.name, jobs: [] };
    groups[owner.email].jobs.push(q);
  });
  return { groups: Object.values(groups).sort((a, b) => b.jobs.length - a.jobs.length), backlog };
}