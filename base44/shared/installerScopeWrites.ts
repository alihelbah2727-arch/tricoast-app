import { resolveSubcontractorForUser, isTradeAssignedTo } from './installerScopeAccess.ts';

/** Roles (besides admin) allowed to write installer-facing scope data. */
export const SCOPE_WRITE_STAFF_ROLES = [
  'admin',
  'sales_manager',
  'scheduling',
  'project_manager',
  'senior_project_manager',
  'operations_manager',
  'data_admin',
  'contract_admin',
];

/**
 * Loads the job a scope write targets and checks the caller may write that
 * trade: staff may write any trade, a subcontractor only the trades their own
 * company was assigned on that job.
 *
 * Returns { quote } on success, or { error, status } describing the refusal.
 */
export async function loadScopeWriteContext(svc, user, quoteId, trade) {
  const quote = await svc.entities.Quote.get(quoteId).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
  if (!quote) return { error: 'Job not found', status: 404 };

  const role = user.role || 'user';
  if (role !== 'admin') {
    const sub = await resolveSubcontractorForUser(svc, user.email);
    if (!sub) return { error: 'No subcontractor company is linked to your account', status: 403 };
    if (!isTradeAssignedTo(quote, trade, sub.name)) {
      return { error: `You are not the assigned subcontractor for ${trade} on this job`, status: 403 };
    }
  }

  return { quote };
}