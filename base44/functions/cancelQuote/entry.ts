import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { notifyAfsChange } from '../../shared/afsAlerts.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!['admin', 'finance', 'contract_admin'].includes(user.role)) {
      return Response.json({ error: 'Only admin, finance and contract admin roles can cancel quotes' }, { status: 403 });
    }

    const { quote_id, cancellation_reason, cancellation_reason_category } = await req.json();

    if (!quote_id) {
      return Response.json({ error: 'Quote ID is required' }, { status: 400 });
    }

    // Fetch the quote
    const quote = await base44.entities.Quote.get(quote_id);
    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    const cancelledAt = new Date().toISOString();
    const cancelledDate = cancelledAt.split('T')[0];

    // Update quote status to cancelled
    await base44.entities.Quote.update(quote_id, {
      status: 'Cancelled',
      is_active: false,
      cancelled_at: cancelledAt,
      cancelled_by: user.email,
      cancellation_reason: cancellation_reason || '',
      cancellation_reason_category: cancellation_reason_category || '',
      notes: quote.notes 
        ? `${quote.notes}\n\n[Cancelled on ${cancelledDate} by ${user.email}]\nReason: ${cancellation_reason || 'Not provided'}`
        : `[Cancelled on ${cancelledDate} by ${user.email}]\nReason: ${cancellation_reason || 'Not provided'}`,
    });

    // Clear any scheduled trade dates
    if (quote.trade_start_dates && Object.keys(quote.trade_start_dates).length > 0) {
      await base44.entities.Quote.update(quote_id, {
        trade_start_dates: {},
      });
    }

    // If there's a linked lead, update it to "No Opportunity"
    if (quote.lead_id) {
      // Service role: contract admins have no Lead update access, but the caller's role was verified above.
      const leads = await base44.asServiceRole.entities.Lead.filter({ id: quote.lead_id });
      if (leads.length > 0) {
        const lead = leads[0];
        await base44.asServiceRole.entities.Lead.update(lead.id, {
          status: 'No Opportunity',
          closing_reason_category: 'Project Cancelled',
          closing_reason_notes: cancellation_reason || 'Project cancelled by customer',
        });
      }
    }

    // Handle associated Purchase Orders
    const cancelNote = `Auto-cancelled: linked job ${quote.quote_number} was cancelled on ${new Date().toISOString().split('T')[0]} by ${user.email}. Reason: ${cancellation_reason || 'Not provided'}`;
    const voidNote = `VOID/CREDIT REQUIRED: linked job ${quote.quote_number} was cancelled but materials were already ordered. Finance approval required. Cancelled by ${user.email} on ${new Date().toISOString().split('T')[0]}. Reason: ${cancellation_reason || 'Not provided'}`;

    let autoCancelledPOs = 0;
    let voidWorkflowPOs = 0;

    try {
      const linkedPOs = await base44.entities.MaterialOrder.filter({ quote_id });
      for (const po of linkedPOs) {
        if (po.po_status === 'Pending') {
          // Safe to auto-cancel — nothing has been ordered yet
          await base44.entities.MaterialOrder.update(po.id, {
            po_status: 'Pending',
            status: 'Incomplete',
            approval_status: 'rejected',
            approval_notes: cancelNote,
            notes: po.notes ? `${po.notes}\n\n${cancelNote}` : cancelNote,
          });
          autoCancelledPOs++;
        } else {
          // Ordered or Received — must go through Finance void/credit workflow
          await base44.entities.MaterialOrder.update(po.id, {
            approval_status: 'pending_approval',
            approval_requested_by: user.email,
            approval_requested_at: new Date().toISOString(),
            approval_notes: voidNote,
            notes: po.notes ? `${po.notes}\n\n${voidNote}` : voidNote,
          });
          // Create a POAuditLog entry for the void workflow
          try {
            await base44.entities.POAuditLog.create({
              po_id: po.id,
              order_number: po.order_number,
              actor_email: user.email,
              actor_name: user.full_name || user.email,
              action: 'approval_requested',
              description: `Void/credit workflow triggered — job ${quote.quote_number} cancelled. PO was in "${po.po_status}" status.`,
              metadata: JSON.stringify({ trigger: 'job_cancellation', quote_id, quote_number: quote.quote_number, po_status_at_cancellation: po.po_status }),
            });
          } catch (auditErr) {
            console.error('Failed to log PO audit entry:', auditErr);
          }
          voidWorkflowPOs++;
        }
      }
      console.log(`POs processed on job cancellation: ${autoCancelledPOs} auto-cancelled, ${voidWorkflowPOs} flagged for void/credit workflow`);
    } catch (poErr) {
      console.error('Failed to process linked POs on cancellation:', poErr);
    }

    // Log the cancellation activity
    try {
      await base44.entities.QuoteActivityLog.create({
        quote_id,
        activity_type: 'status_change',
        description: `Quote cancelled by ${user.email}. Reason: ${cancellation_reason || 'Not provided'}. POs auto-cancelled: ${autoCancelledPOs}. POs flagged for void/credit: ${voidWorkflowPOs}.`,
        actor_email: user.email,
        actor_name: user.full_name,
      });
    } catch (logErr) {
      console.error('Failed to log cancellation activity:', logErr);
    }

    // A cancelled AFS change order must reach project management, scheduling and
    // the assigned subcontractors, not only finance.
    if (quote.renovation_type === 'AFS Add-on' && quote.parent_quote_id) {
      try {
        const parents = await base44.asServiceRole.entities.Quote.filter({ id: quote.parent_quote_id });
        if (parents && parents[0]) {
          await notifyAfsChange(base44, {
            action: 'cancelled',
            addonQuote: quote,
            parentQuote: parents[0],
            actorEmail: user.email,
          });
        }
      } catch (afsErr) {
        console.error('notifyAfsChange (cancelled add-on) failed:', afsErr);
      }
    }

    return Response.json({
      success: true,
      message: 'Quote cancelled successfully',
      quote_number: quote.quote_number,
      pos_auto_cancelled: autoCancelledPOs,
      pos_void_workflow: voidWorkflowPOs,
    });
  } catch (error) {
    console.error('Error cancelling quote:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});