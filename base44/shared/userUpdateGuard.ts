/**
 * Field rules for the user-management endpoint.
 *
 * That endpoint writes with service-role privileges, so the platform's normal
 * User-update permission check never runs. Everything a caller may change is
 * decided here instead: an explicit allow-list, plus a second tier of fields
 * (roles, commission, pricing adjustments, approval flags, managed regions)
 * that only a caller who is already an admin may touch. Anything not on the
 * list is refused rather than silently dropped, so a caller cannot smuggle a
 * field through and an out-of-date screen reports the problem instead of
 * appearing to save.
 *
 * Pure so the rules can be pinned by tests.
 */

/** Roles allowed to change another user's record at all. */
export const USER_UPDATE_ROLES = ['admin', 'sales_manager', 'data_admin'];

/** Roles that may be assigned to a user. */
export const ASSIGNABLE_ROLES = [
  'admin',
  'user',
  'sales_manager',
  'scheduling',
  'po_orderer',
  'contractor',
  'subcontractor',
  'finance',
  'data_admin',
  'project_manager',
  'senior_project_manager',
  'operations_manager',
  'contract_admin',
  'hr',
];

/** Operational fields any permitted manager may set. */
export const MANAGER_FIELDS = [
  'display_name',
  'language',
  'region',
  'assigned_stores',
  'assigned_districts',
];

/** Fields that decide what a user can do or earn — admins only. */
export const ADMIN_ONLY_FIELDS = [
  'role',
  'available_roles',
  'commission_rate',
  'service_price_adjustment_pct',
  'requires_quote_approval',
  'can_bypass_custom_approval',
  'managed_regions',
];

export type SanitizeResult =
  | { ok: true; update: Record<string, unknown> }
  | { ok: false; status: number; error: string };

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

/**
 * Decide whether this caller may write this change, and return the exact
 * object to write — nothing the caller sent that is not on the allow-list ever
 * reaches the database.
 */
export function sanitizeUserUpdate(callerRole: string, data: unknown): SanitizeResult {
  if (!USER_UPDATE_ROLES.includes(String(callerRole || ''))) {
    return { ok: false, status: 403, error: 'Forbidden' };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, status: 400, error: 'data is required' };
  }

  const incoming = data as Record<string, unknown>;
  const keys = Object.keys(incoming);
  if (!keys.length) {
    return { ok: false, status: 400, error: 'Nothing to update' };
  }

  const unknown = keys.filter(
    (key) => !MANAGER_FIELDS.includes(key) && !ADMIN_ONLY_FIELDS.includes(key),
  );
  if (unknown.length) {
    return {
      ok: false,
      status: 400,
      error: `These fields cannot be changed here: ${unknown.join(', ')}`,
    };
  }

  if (callerRole !== 'admin') {
    const denied = keys.filter((key) => ADMIN_ONLY_FIELDS.includes(key));
    if (denied.length) {
      return {
        ok: false,
        status: 403,
        error: `Only an admin can change: ${denied.join(', ')}`,
      };
    }
  }

  if ('role' in incoming && !ASSIGNABLE_ROLES.includes(String(incoming.role))) {
    return { ok: false, status: 400, error: 'That role does not exist' };
  }
  if ('available_roles' in incoming) {
    if (!isStringArray(incoming.available_roles)) {
      return { ok: false, status: 400, error: 'available_roles must be a list of roles' };
    }
    const bad = incoming.available_roles.filter((r) => !ASSIGNABLE_ROLES.includes(r));
    if (bad.length) {
      return { ok: false, status: 400, error: `These roles do not exist: ${bad.join(', ')}` };
    }
  }
  if ('managed_regions' in incoming && !isStringArray(incoming.managed_regions)) {
    return { ok: false, status: 400, error: 'managed_regions must be a list of regions' };
  }
  if ('assigned_stores' in incoming && !isStringArray(incoming.assigned_stores)) {
    return { ok: false, status: 400, error: 'assigned_stores must be a list of store numbers' };
  }
  if ('assigned_districts' in incoming && !isStringArray(incoming.assigned_districts)) {
    return { ok: false, status: 400, error: 'assigned_districts must be a list of districts' };
  }
  if ('commission_rate' in incoming) {
    const rate = Number(incoming.commission_rate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      return { ok: false, status: 400, error: 'commission_rate must be between 0 and 100' };
    }
  }
  if ('service_price_adjustment_pct' in incoming) {
    const pct = Number(incoming.service_price_adjustment_pct);
    if (!Number.isFinite(pct)) {
      return { ok: false, status: 400, error: 'service_price_adjustment_pct must be a number' };
    }
  }

  const update: Record<string, unknown> = {};
  for (const key of keys) update[key] = incoming[key];
  return { ok: true, update };
}