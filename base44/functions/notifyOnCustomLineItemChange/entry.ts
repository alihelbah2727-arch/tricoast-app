import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { event, data, old_data } = await req.json();

    if (event.entity_name !== 'ServiceLineItem' || !data.is_custom) {
      return Response.json({ success: true });
    }

    const approvalStatus = data.approval_status;
    const oldApprovalStatus = old_data?.approval_status;

    // For update events: only notify if approval_status actually changed
    if (event.type === 'update' && approvalStatus === oldApprovalStatus) {
      return Response.json({ success: true });
    }

    // Skip if not Pending on create
    if (event.type === 'create' && approvalStatus !== 'Pending') {
      return Response.json({ success: true });
    }

    // Notify admins when custom line item is Pending (created or changed back to Pending).
    // 'pending_approval' is the Notification type defined in the entity schema — the old
    // 'approval' value was rejected and silently broke this notification. Each write is
    // isolated so one bad recipient cannot stop the rest.
    if (approvalStatus === 'Pending') {
      const admins = await base44.asServiceRole.entities.User.filter({ role: 'admin' });
      
      for (const admin of admins) {
        try {
          await base44.asServiceRole.entities.Notification.create({
            user_email: admin.email,
            type: 'pending_approval',
            message: `Custom line item "${data.line_item_name}" on quote ${data.quote_id} requires your approval.`,
            quote_id: data.quote_id,
            read: false,
          });
        } catch (e) {
          console.warn('Pending approval notification failed for', admin.email, (e as Error)?.message);
        }
      }
    } 
    // Notify creator when approved
    else if (approvalStatus === 'Approved' && data.created_by) {
      const creators = await base44.asServiceRole.entities.User.filter({ email: data.created_by });
      
      if (creators.length > 0) {
        const quote = await base44.asServiceRole.entities.Quote.filter({ id: data.quote_id }).then(r => r[0]);
        
        for (const creator of creators) {
          try {
            await base44.asServiceRole.entities.Notification.create({
              user_email: creator.email,
              type: 'approved',
              message: `Your custom line item "${data.line_item_name}" has been approved${quote ? ` for quote ${quote.quote_number}` : ''}.`,
              quote_id: data.quote_id,
              read: false,
            });
          } catch (e) {
            console.warn('Approval notification failed for', creator.email, (e as Error)?.message);
          }
        }
      }
    }

    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});