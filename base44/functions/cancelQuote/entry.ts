import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!['admin', 'finance'].includes(user.role)) {
      return Response.json({ error: 'Only admin and finance roles can cancel quotes' }, { status: 403 });
    }

    const { quote_id, cancellation_reason } = await req.json();

    if (!quote_id) {
      return Response.json({ error: 'Quote ID is required' }, { status: 400 });
    }

    // Fetch the quote
    const quote = await base44.entities.Quote.get(quote_id);
    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    // Update quote status to cancelled
    await base44.entities.Quote.update(quote_id, {
      status: 'Cancelled',
      is_active: false,
      notes: quote.notes 
        ? `${quote.notes}\n\n[Cancelled on ${new Date().toISOString().split('T')[0]} by ${user.email}]\nReason: ${cancellation_reason || 'Not provided'}`
        : `[Cancelled on ${new Date().toISOString().split('T')[0]} by ${user.email}]\nReason: ${cancellation_reason || 'Not provided'}`,
    });

    // Clear any scheduled trade dates
    if (quote.trade_start_dates && Object.keys(quote.trade_start_dates).length > 0) {
      await base44.entities.Quote.update(quote_id, {
        trade_start_dates: {},
      });
    }

    // If there's a linked lead, update it to "No Opportunity"
    if (quote.lead_id) {
      const leads = await base44.entities.Lead.filter({ id: quote.lead_id });
      if (leads.length > 0) {
        const lead = leads[0];
        await base44.entities.Lead.update(lead.id, {
          status: 'No Opportunity',
          closing_reason_category: 'Project Cancelled',
          closing_reason_notes: cancellation_reason || 'Project cancelled by customer',
        });
      }
    }

    // Notify relevant parties (optional - can be expanded)
    console.log(`Quote ${quote.quote_number} cancelled by ${user.email}`);

    // Log the cancellation activity
    try {
      await base44.entities.QuoteActivityLog.create({
        quote_id,
        activity_type: 'status_change',
        description: `Quote cancelled by ${user.email}. Reason: ${cancellation_reason || 'Not provided'}`,
        actor_email: user.email,
        actor_name: user.full_name,
      });
    } catch (logErr) {
      console.error('Failed to log cancellation activity:', logErr);
    }

    return Response.json({
      success: true,
      message: 'Quote cancelled successfully',
      quote_number: quote.quote_number,
    });
  } catch (error) {
    console.error('Error cancelling quote:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});