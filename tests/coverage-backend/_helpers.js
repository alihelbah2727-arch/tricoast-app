// Shared helpers for tests/coverage-backend/*.test.js (business-logic tests of
// base44/functions/<name>/entry.ts through the fake Base44 harness).
// Synthetic data only: example.test addresses, made-up names, 555 phone numbers.
import { afterEach } from 'vitest';
import { createFakeBase44, deactivate, loadFunction } from '../harness/index.js';

export { createFakeBase44, deactivate, loadFunction };

/** Register the standard afterEach(deactivate) for a test file. */
export function useHarness() {
  afterEach(() => deactivate());
}

export const daysAgo = (n) => new Date(Date.now() - n * 86_400_000).toISOString();
export const daysFromNow = (n) => new Date(Date.now() + n * 86_400_000).toISOString();
export const dateOnly = (iso) => String(iso).slice(0, 10);

/** Synthetic staff users, one per role. Pass overrides to change fields. */
export const staff = {
  admin: (o = {}) => ({ id: 'u-admin', email: 'admin@example.test', full_name: 'Test Admin', role: 'admin', ...o }),
  salesManager: (o = {}) => ({ id: 'u-sm', email: 'manager@example.test', full_name: 'Test Manager', role: 'sales_manager', ...o }),
  finance: (o = {}) => ({ id: 'u-fin', email: 'finance@example.test', full_name: 'Test Finance', role: 'finance', ...o }),
  dataAdmin: (o = {}) => ({ id: 'u-da', email: 'dataadmin@example.test', full_name: 'Test DataAdmin', role: 'data_admin', ...o }),
  contractAdmin: (o = {}) => ({ id: 'u-ca', email: 'contracts@example.test', full_name: 'Test Contracts', role: 'contract_admin', ...o }),
  scheduling: (o = {}) => ({ id: 'u-sch', email: 'scheduling@example.test', full_name: 'Test Scheduler', role: 'scheduling', ...o }),
  pm: (o = {}) => ({ id: 'u-pm', email: 'pm@example.test', full_name: 'Test PM', role: 'project_manager', ...o }),
  poOrderer: (o = {}) => ({ id: 'u-po', email: 'po@example.test', full_name: 'Test PO', role: 'po_orderer', ...o }),
  rep: (o = {}) => ({ id: 'u-rep', email: 'rep@example.test', full_name: 'Test Rep', role: 'user', ...o }),
  rep2: (o = {}) => ({ id: 'u-rep2', email: 'rep2@example.test', full_name: 'Other Rep', role: 'user', ...o }),
  subcontractor: (o = {}) => ({ id: 'u-sub', email: 'sub@example.test', full_name: 'Test Sub', role: 'subcontractor', ...o }),
};

/** Build env + load function in one go. */
export async function setup(name, opts = {}) {
  const env = createFakeBase44(opts);
  const fn = await loadFunction(name, env);
  return { env, fn };
}

/** Last record written for an entity (by insertion order). */
export const only = (env, entity) => {
  const rows = env.records(entity);
  if (rows.length !== 1) throw new Error(`expected exactly one ${entity}, got ${rows.length}`);
  return rows[0];
};

/** All recipients of every outbound email, flattened and lower-cased. */
export const recipients = (env) => env.emails().flatMap((e) => e.to.map((t) => String(t).toLowerCase()));

/** Writes excluding audit/log entities (for "nothing changed" assertions). */
export const businessWrites = (env, ignore = ['AuditLog', 'EmailLog', 'ActivityLog', 'FunctionErrorLog']) =>
  env.writes().filter((w) => !ignore.includes(w.entity));
