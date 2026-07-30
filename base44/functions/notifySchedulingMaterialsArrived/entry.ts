import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { material_order_ids } = await req.json();

    if (!Array.isArray(material_order_ids) || material_order_ids.length === 0) {
      return Response.json({ error: 'material_order_ids must be a non-empty array' }, { status: 400 });
    }

    const today = new Date().toISOString().split('T')[0];
    let notifiedCount = 0;

    for (const orderId of material_order_ids) {
      const order = await base44.asServiceRole.entities.MaterialOrder.get(orderId);
      if (order && !order.materials_arrived_date) {
        await base44.asServiceRole.entities.MaterialOrder.update(orderId, {
          materials_arrived_date: today
        });
        notifiedCount++;
      }
    }

    // Send email notification to scheduling
    const schedulingEmail = 'scheduling@tricoastrenovations.com';
    const orderNumbers = await Promise.all(
      material_order_ids.map(async (id) => {
        const order = await base44.asServiceRole.entities.MaterialOrder.get(id);
        return order?.order_number || id;
      })
    );

    const body = `<p>The following material orders have arrived on-site:</p><ul>${orderNumbers.map(num => `<li>${num}</li>`).join('')}</ul><p>Please update the scheduling system accordingly.</p>`;

    await base44.asServiceRole.integrations.Core.SendEmail({
      to: schedulingEmail,
      subject: `Materials Arrived Notification – ${orderNumbers.length} PO${orderNumbers.length !== 1 ? 's' : ''}`,
      body
    });

    // Send to global CC emails
    const ccEmails = await getNotificationCCEmails(base44);
    if (ccEmails.length > 0) {
      const ccBody = `<p>The following material orders have arrived on-site:</p><ul>${orderNumbers.map(num => `<li>${num}</li>`).join('')}</ul><p style="color:#888;font-size:12px;">This is a CC copy of an automated Tri Coast notification.</p>`;
      for (const ccEmail of ccEmails) {
        await base44.asServiceRole.integrations.Core.SendEmail({
          to: ccEmail,
          subject: `[CC] Materials Arrived Notification – ${orderNumbers.length} PO${orderNumbers.length !== 1 ? 's' : ''}`,
          body: ccBody,
        }).catch(e => console.error('CC email error:', e.message));
      }
    }

    return Response.json({
      success: true,
      notifiedCount,
      orderNumbers
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});