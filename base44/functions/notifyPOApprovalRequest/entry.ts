import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

/**
 * Notifies finance / admin users when a purchase order is submitted for approval.
 *
 * Payload:
 *   po_id            — MaterialOrder id
 *   order_number     — PO number
 *   customer_name    — customer on the PO
 *   total_amount     — PO total
 *   submitter_email  — who submitted (optional, for context)
 *   submitter_name   — display name of submitter (optional)
 */
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    let { po_id, order_number, customer_name, total_amount, submitter_email, submitter_name } = await req.json();

    // Backfill from the PO record when the caller omitted display fields
    if (po_id && (!order_number || !customer_name)) {
      try {
        const po = await base44.asServiceRole.entities.MaterialOrder.get(po_id);
        if (po) {
          order_number = order_number || po.order_number;
          customer_name = customer_name || po.customer_name;
          total_amount = total_amount ?? po.total_amount;
          submitter_email = submitter_email || po.approval_requested_by;
        }
      } catch (e) {
        console.error('notifyPOApprovalRequest: backfill failed:', e?.message || e);
      }
    }

    const amount = Number(total_amount || 0);
    const fmtAmount = `$${amount.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    // Notify admins + finance + contract_admin
    const allUsers = await base44.asServiceRole.entities.User.list();
    const recipients = allUsers.filter(
      (u: any) => u.email && ['admin', 'finance', 'contract_admin'].includes(u.role)
    );
    const eligible = await filterRecipientsByNotificationRule(base44, 'po_approval_request', recipients);

    if (eligible.length === 0) {
      return Response.json({ success: true, notified: 0, skipped: 'no eligible recipients' });
    }

    const appUrl = req.headers.get('origin') || 'https://app.base44.com';
    const poUrl = `${appUrl}/material-order/${po_id}`;

    const subject = `PO Approval Required — ${order_number || ''} (${customer_name || ''}) · ${fmtAmount}`.trim();
    const body = `
      <div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#333;max-width:600px;margin:0 auto;">
        <div style="background:#1B2A4A;color:white;padding:20px 28px;border-radius:8px 8px 0 0;">
          <h2 style="margin:0;font-size:20px;">Purchase Order Approval Required</h2>
          <p style="margin:4px 0 0;opacity:0.85;font-size:13px;">Tri Coast OS — Action Required</p>
        </div>
        <div style="background:#ffffff;padding:24px 28px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px;">
          <p style="margin:0 0 16px;">A purchase order has been submitted and is awaiting Finance / Admin sign-off.</p>
          <table style="width:100%;border-collapse:collapse;font-size:13px;margin:0 0 16px;">
            <tr style="background:#f9fafb;"><td style="padding:10px 14px;font-weight:600;width:40%;">PO Number</td><td style="padding:10px 14px;font-family:monospace;font-weight:700;">${order_number || '—'}</td></tr>
            <tr><td style="padding:10px 14px;font-weight:600;">Customer</td><td style="padding:10px 14px;">${customer_name || '—'}</td></tr>
            <tr style="background:#f9fafb;"><td style="padding:10px 14px;font-weight:600;">Total Amount</td><td style="padding:10px 14px;font-weight:700;">${fmtAmount}</td></tr>
            <tr><td style="padding:10px 14px;font-weight:600;">Submitted By</td><td style="padding:10px 14px;">${submitter_name || submitter_email || '—'}</td></tr>
          </table>
          <div style="text-align:center;margin:20px 0;">
            <a href="${poUrl}" style="display:inline-block;padding:12px 28px;background:#F26522;color:white;text-decoration:none;border-radius:8px;font-weight:700;font-size:14px;">Review & Approve PO</a>
          </div>
          <p style="font-size:12px;color:#888;">Open the PO in Tri Coast OS to approve or reject it. You can also review it from the Approvals dashboard → PO Approvals tab.</p>
        </div>
      </div>
    `;

    await Promise.all(eligible.map(async (u: any) => {
      await Promise.all([
        base44.asServiceRole.integrations.Core.SendEmail({
          from_name: 'Tri Coast OS',
          to: u.email,
          subject,
          body,
        }),
        base44.asServiceRole.entities.Notification.create({
          user_email: u.email,
          type: 'po_approval_request',
          message: `PO ${order_number || ''} (${customer_name || ''}) · ${fmtAmount} submitted by ${submitter_name || submitter_email || '—'} is pending your approval.`,
          read: false,
        }).catch((e: any) => console.error('notifyPOApprovalRequest: notification create failed:', e?.message || e)),
      ]);
    }));

    return Response.json({ success: true, notified: eligible.length });
  } catch (error) {
    console.error('notifyPOApprovalRequest error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}