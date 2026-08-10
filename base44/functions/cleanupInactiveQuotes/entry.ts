import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const ADMIN_SECRET = Deno.env.get('CLEANUP_SECRET') || Deno.env.get('BASE44_APP_ID');

Deno.serve(async (req) => {
    // Only allow requests from authenticated admins or internal workflow calls
    const authHeader = req.headers.get('authorization') || '';
    const base44 = createClientFromRequest(req);

    let isAuthorized = false;
    // Allow internal workflow/cron calls via a shared secret header
    if (ADMIN_SECRET && authHeader === `Bearer ${ADMIN_SECRET}`) {
      isAuthorized = true;
    } else {
      // Otherwise require an authenticated admin user
      try {
        const me = await base44.auth.me();
        if (me && me.role === 'admin') isAuthorized = true;
      } catch (_) { /* not authenticated */ }
    }

    if (!isAuthorized) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // This is a scheduled/admin function — use service role
    const cutoffDays = 60;
    const cutoffAgo = new Date();
    cutoffAgo.setDate(cutoffAgo.getDate() - cutoffDays);
    const cutoffISO = cutoffAgo.toISOString();

    // Fetch all inactive quotes regardless of status
    const quotes = await base44.asServiceRole.entities.Quote.filter({
        is_active: false
    });

    // Filter to only those updated more than ${cutoffDays} days ago
    const staleQuotes = quotes.filter(q => {
        const updatedAt = new Date(q.updated_date);
        return updatedAt < cutoffAgo;
    });

    console.log(`Found ${staleQuotes.length} inactive quotes older than ${cutoffDays} days to delete.`);

    let deleted = 0;
    let errors = 0;

    for (const quote of staleQuotes) {
        try {
            // Delete associated service line items
            const serviceLines = await base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quote.id });
            for (const sl of serviceLines) {
                await base44.asServiceRole.entities.ServiceLineItem.delete(sl.id);
            }

            // Delete associated material line items
            const materialLines = await base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quote.id });
            for (const ml of materialLines) {
                await base44.asServiceRole.entities.MaterialLineItem.delete(ml.id);
            }

            // Delete associated quote reports
            const reports = await base44.asServiceRole.entities.QuoteReport.filter({ quote_id: quote.id });
            for (const r of reports) {
                await base44.asServiceRole.entities.QuoteReport.delete(r.id);
            }

            // Delete the quote itself
            await base44.asServiceRole.entities.Quote.delete(quote.id);

            console.log(`Deleted quote ${quote.quote_number || quote.id} (customer: ${quote.customer_name}, last updated: ${quote.updated_date})`);
            deleted++;
        } catch (err) {
            console.error(`Failed to delete quote ${quote.id}: ${err.message}`);
            errors++;
        }
    }

    return Response.json({
        success: true,
        processed: staleQuotes.length,
        deleted,
        errors,
        cutoff_date: cutoffISO
    });
});