import { base44 } from '@/api/base44Client';

/**
 * Append a ScopeAuditLog entry for a change made to a quote's scope document.
 * Failures are swallowed so logging never blocks the user's own action.
 */
export async function logScopeAudit({ quote, trade, action, description, actor }) {
  if (!quote?.id || !action) return;
  try {
    await base44.entities.ScopeAuditLog.create({
      quote_id: quote.id,
      quote_number: quote.quote_number || '',
      trade: trade || '',
      action,
      description: description || '',
      actor_email: actor?.email || '',
      actor_name: actor?.name || '',
    });
  } catch {
    // swallow — audit logging must not interrupt the user's action
  }
}