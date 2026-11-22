import { LIFECYCLE_ARCHIVED, LIFECYCLE_TRASHED } from './quoteLifecycle.ts';

// Brings an auto-archived (or trashed) quote back to the active list. Puts the
// quote back to New with approval pending so current pricing is reviewed before
// it can be resent. The lifecycle clock restarts from the reactivation date
// (archive after another 60 days, Trash after another 6 months) while
// created_date is left unchanged.
//
// Shared by the direct admin action (reactivateQuote) and the admin decision on
// a consultant's reactivation request (decideQuoteReactivation), so the two can
// never drift apart.
export class ReactivationError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function reactivateArchivedQuote(
  base44: any,
  quoteId: string,
  actor: { email: string; full_name?: string }
) {
  const quote = await base44.asServiceRole.entities.Quote.get(quoteId).catch((e: any) =>
    e?.status === 404 ? null : Promise.reject(e)
  );
  if (!quote) throw new ReactivationError('Quote not found', 404);
  if (quote.lifecycle_state !== LIFECYCLE_ARCHIVED && quote.lifecycle_state !== LIFECYCLE_TRASHED) {
    throw new ReactivationError('Quote is not archived or trashed', 400);
  }

  const previousState = quote.lifecycle_state;
  const previousStatus = quote.status || '';
  const now = new Date().toISOString();

  await base44.asServiceRole.entities.Quote.update(quoteId, {
    lifecycle_state: 'active',
    lifecycle_archived_at: null,
    lifecycle_archived_by: null,
    lifecycle_trashed_at: null,
    lifecycle_trashed_by: null,
    lifecycle_reactivated_at: now,
    lifecycle_reactivated_by: actor.email,
    lifecycle_review_required: true,
    status: 'New',
    approval_status: 'pending_approval',
    approval_requested_at: now,
  });

  try {
    await base44.asServiceRole.entities.QuoteActivityLog.create({
      quote_id: quoteId,
      quote_number: quote.quote_number || '',
      action: 'status_changed',
      description: `Quote reactivated from ${previousState} by ${actor.email}. Restored to New; pricing review required before resending.`,
      old_value: `${previousState}:${previousStatus}`,
      new_value: `active:New`,
      actor_email: actor.email,
      actor_name: actor.full_name || actor.email,
    });
  } catch (e: any) {
    console.warn('reactivateArchivedQuote: activity log failed', quoteId, e?.message || e);
  }

  return { quote, previousState, previousStatus };
}