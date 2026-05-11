import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { event, data, old_data } = await req.json();

    if (event.entity_name !== 'ServiceLineItem' || !data.is_custom) {
      return Response.json({ success: true });
    }

    const approvalStatus = data.approval_status;
    const oldApprovalStatus = old_data?.approval_status;

    // For create events: notify if status is Pending
    // For update events: notify only if approval_status changed
    if (event.type === 'update' && approvalStatus === oldApprovalStatus) {
      return Response.json({ success: true });
    }

    if (event.type === 'create' && approvalStatus !== 'Pending') {
      return Response.json({ success: true });
    }

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('microsoft_teams');

    if (approvalStatus === 'Pending') {
      // Notify admins via Teams
      const admins = await base44.asServiceRole.entities.User.filter({ role: 'admin' });
      const connectorId = '69fe47d47271a0db3c7ddfda'; // Microsoft Teams app-user connector

      for (const admin of admins) {
        try {
          const { accessToken: adminToken } = await base44.asServiceRole.connectors.getCurrentAppUserConnection(connectorId, admin.email);
          
          if (adminToken) {
            const userRes = await fetch('https://graph.microsoft.com/v1.0/me', {
              headers: { 'Authorization': `Bearer ${adminToken}` }
            });
            const user = await userRes.json();

            if (user.id) {
              await fetch(`https://graph.microsoft.com/v1.0/chats/${user.id}/messages`, {
                method: 'POST',
                headers: {
                  'Authorization': `Bearer ${adminToken}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                  contentType: 'html',
                  content: `<p><strong>Custom Line Item Pending Approval</strong></p><p>Line Item: ${data.line_item_name}<br/>Created By: ${data.created_by}<br/>Unit Price: $${(data.unit_price || 0).toFixed(2)}</p>`
                })
              });
            }
          }
        } catch (err) {
          // Admin may not have Teams connected, skip silently
        }
      }
    } else if (approvalStatus === 'Approved') {
      // Notify sales rep/creator
      if (data.created_by) {
        const creators = await base44.asServiceRole.entities.User.filter({ email: data.created_by });
        
        if (creators.length > 0) {
          const userRes = await fetch('https://graph.microsoft.com/v1.0/me', {
            headers: { 'Authorization': `Bearer ${accessToken}` }
          });
          const user = await userRes.json();

          if (user.id) {
            await fetch(`https://graph.microsoft.com/v1.0/chats/${user.id}/messages`, {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                contentType: 'html',
                content: `<p><strong>Custom Line Item Approved</strong></p><p>Line Item: ${data.line_item_name}<br/>Approved Unit Price: $${(data.approved_unit_price || data.unit_price || 0).toFixed(2)}</p>`
              })
            });
          }
        }
      }
    }

    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});