import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
    const base44 = createClientFromRequest(req);

    // This is a scheduled/admin function — use service role
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const cutoffISO = thirtyDaysAgo.toISOString();

    // Fetch all inactive Pending quotes
    const quotes = await base44.asServiceRole.entities.Quote.filter({
        is_active: false,
        status: 'Pending'
    });

    // Filter to only those updated more than 30 days ago
    const staleQuotes = quotes.filter(q => {
        const updatedAt = new Date(q.updated_date);
        return updatedAt < thirtyDaysAgo;
    });

    console.log(`Found ${staleQuotes.length} inactive quotes older than 30 days to delete.`);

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