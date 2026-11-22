// Shared QA access helpers for the Release Gate functions: who may use the QA
// module, who counts as an IT Manager, and the bounded paged read every QA
// function needs. Kept in base44/shared so both functions import one copy.

export const QA_STAFF_ROLES = [
  'admin',
  'user',
  'sales_manager',
  'scheduling',
  'po_orderer',
  'finance',
  'data_admin',
  'project_manager',
  'senior_project_manager',
  'operations_manager',
  'contract_admin',
];

export function normalizeEmail(value) {
  return String(value == null ? '' : value).trim().toLowerCase();
}

export function pageItems(result) {
  if (Array.isArray(result)) return result;
  if (result && Array.isArray(result.items)) return result.items;
  return [];
}

/** Staff who may see and work on QA records (contractor logins never can). */
export function isQaStaff(user) {
  if (!user) return false;
  return QA_STAFF_ROLES.indexOf(String(user.role || '')) !== -1;
}

export function isAdmin(user) {
  return !!user && (user.role === 'admin' || user.role === 'data_admin');
}

/**
 * Paged read with a page cap, so one release evaluation can never read forever.
 * Returns the rows plus whether the record set was read completely.
 */
export async function fetchAll(entity, query, sort, pageSize, maxPages) {
  const items = [];
  const limit = pageSize || 200;
  const pages = maxPages || 4;
  let cursor = null;
  for (let page = 0; page < pages; page += 1) {
    const result = await entity.filter(query, cursor ? { sort, limit, cursor } : { sort, limit });
    pageItems(result).forEach((row) => items.push(row));
    if (!result || !result.has_more || !result.next_cursor) {
      return { items, complete: true };
    }
    cursor = result.next_cursor;
  }
  return { items, complete: false };
}

/**
 * The IT Managers: the addresses configured in QA settings, or every admin when
 * that list is empty (the same fallback the Critical-bug alerts use).
 */
export async function resolveItManagers(base44) {
  const svc = base44.asServiceRole.entities;
  try {
    const settingsPage = await svc.QASettings.list('-created_date', 1);
    const settings = pageItems(settingsPage)[0] || {};
    const configured = (settings.it_manager_emails || []).map(normalizeEmail).filter(Boolean);
    if (configured.length) return { emails: Array.from(new Set(configured)), source: 'settings' };
  } catch (error) {
    // fall through to the admin fallback
  }
  try {
    const usersPage = await svc.User.list('-created_date', 500);
    const admins = pageItems(usersPage)
      .filter((row) => row.role === 'admin')
      .map((row) => normalizeEmail(row.email))
      .filter(Boolean);
    return { emails: Array.from(new Set(admins)), source: 'admins' };
  } catch (error) {
    return { emails: [], source: 'none' };
  }
}

/** Only an IT Manager (or an admin) may approve a release or waive a High bug. */
export async function isItManager(base44, user) {
  if (isAdmin(user)) return true;
  const email = normalizeEmail(user && user.email);
  if (!email) return false;
  const { emails } = await resolveItManagers(base44);
  return emails.indexOf(email) !== -1;
}