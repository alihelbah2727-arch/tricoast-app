import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Milestones that can be reconstructed from a timestamp field on the Quote.
const BACKFILL_MILESTONES = [
  { field: 'created_date', action: 'quote_created', desc: 'Quote created', source: 'created_date' },
  { field: 'sold_date', action: 'status_changed', desc: 'Status changed to "Sold"', source: 'sold_date', new_value: 'Sold' },
  { field: 'last_sent_at', action: 'contract_sent', desc: 'Contract/quote sent to customer', source: 'last_sent_at' },
  { field: 'approval_requested_at', action: 'approval_requested', desc: 'Approval requested', source: 'approval_requested_at' },
  { field: 'customer_signature_date', action: 'contract_signed', desc: 'Customer signed the contract', source: 'customer_signature_date' },
  { field: 'rep_signature_date', action: 'rep_signed', desc: 'Sales rep signed the contract', source: 'rep_signature_date' },
  { field: 'signed_contract_uploaded_date', action: 'contract_uploaded', desc: 'Signed contract uploaded', source: 'signed_contract_uploaded_date' },
  { field: 'job_start_date', action: 'job_scheduled', desc: 'Job start date set', source: 'job_start_date' },
  { field: 'manually_archived_at', action: 'quote_archived', desc: 'Job archived from scheduling', source: 'manually_archived_at' },
  { field: 'deleted_at', action: 'quote_deleted', desc: 'Quote archived (soft-deleted)', source: 'deleted_at' },
  { field: 'pinned_at', action: 'quote_pinned', desc: 'Quote pinned', source: 'pinned_at' },
  { field: 'cancelled_at', action: 'status_changed', desc: 'Status changed to "Cancelled"', source: 'cancelled_at', new_value: 'Cancelled' },
];

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const dryRun = body.dry_run === true;
    const limit = body.limit || 500;

    let processed = 0;
    let created = 0;
    let skipped = 0;
    let cursor: string | undefined = undefined;
    let hasMore = true;

    while (hasMore && processed < limit) {
      const page = await base44.asServiceRole.entities.Quote.list({
        sort: '-created_date',
        limit: 25,
        cursor,
      });
      const quotes = page.items || [];
      cursor = page.next_cursor;
      hasMore = page.has_more;

      if (quotes.length === 0) break;

      // Batch-fetch existing logs for all quotes in this page at once
      const quoteIds = quotes.map(q => q.id);
      const existingLogs = await base44.asServiceRole.entities.QuoteActivityLog.filter(
        { quote_id: { $in: quoteIds } },
        { limit: 1000, fields: ['quote_id', 'action', 'is_backfilled', 'backfilled_from'] }
      );
      const logsArr: any[] = (existingLogs as any).items || (existingLogs as any) || [];

      // Build map: quote_id → array of { action, is_backfilled, backfilled_from }
      const logsByQuote = new Map<string, any[]>();
      for (const l of logsArr) {
        if (!logsByQuote.has(l.quote_id)) logsByQuote.set(l.quote_id, []);
        logsByQuote.get(l.quote_id)!.push(l);
      }

      const toCreate: any[] = [];

      for (const quote of quotes) {
        processed++;
        if (processed > limit) break;

        const existing = logsByQuote.get(quote.id) || [];

        for (const m of BACKFILL_MILESTONES) {
          const tsValue = (quote as any)[m.field];
          if (!tsValue) continue;

          // Skip if a live (non-backfilled) entry with this action already exists
          const hasLive = existing.some(l => l.action === m.action && !l.is_backfilled);
          if (hasLive) continue;

          // Skip if a backfilled entry from this same source already exists
          const hasBackfilled = existing.some(l =>
            l.action === m.action && l.is_backfilled && l.backfilled_from === m.source
          );
          if (hasBackfilled) continue;

          toCreate.push({
            quote_id: quote.id,
            quote_number: quote.quote_number || '',
            actor_email: 'system',
            actor_name: 'System',
            action: m.action,
            description: m.desc,
            new_value: m.new_value || '',
            is_backfilled: true,
            backfilled_from: m.source,
          });
        }
      }

      if (toCreate.length === 0) {
        skipped += quotes.length;
      } else {
        if (!dryRun) {
          await base44.asServiceRole.entities.QuoteActivityLog.bulkCreate(toCreate);
        }
        created += toCreate.length;
        skipped += quotes.length - toCreate.length;
      }

      // Small delay to avoid rate limits between pages
      await new Promise(r => setTimeout(r, 500));
    }

    return Response.json({
      success: true,
      dry_run: dryRun,
      processed,
      created,
      skipped,
      has_more: hasMore,
      message: dryRun
        ? `Dry run: would create ${created} backfilled entries across ${processed} quotes`
        : `Backfilled ${created} entries across ${processed} quotes (${skipped} had complete history)`,
    });
  } catch (error) {
    console.error('backfillQuoteActivityHistory error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}