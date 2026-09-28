import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

/**
 * Notifies the person who submitted an approval request that their submission
 * has been approved or rejected. Works across all approval types in the app:
 * quotes, custom line items, purchase orders, and scope reviews.
 *
 * Payload:
 *   requester_email   — email of the person who submitted (required)
 *   decision          — 'approved' | 'rejected' (required)
 *   item_type         — 'Quote' | 'Custom Line Item' | 'Purchase Order' | 'Scope Review'
 *   item_label        — quote number, line item name, PO number, or trade
 *   customer_name     — optional context
 *   notes             — admin's approval/rejection notes (optional)
 *   reviewed_by       — name/email of the admin who decided
 *   link_url          — optional deep link to the record
 */
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const {
      requester_email,
      decision,
      item_type,
      item_label,
      customer_name,
      notes,
      reviewed_by,
      link_url,
    } = await req.json();

    if (!requester_email) {
      return Response.json({ success: true, notified: 0, skipped: 'no requester email' });
    }
    const isApproved = String(decision).toLowerCase() === 'approved';

    const subject = isApproved
      ? `✅ ${item_type} Approved — ${item_label || ''}`.trim()
      : `❌ ${item_type} ${customer_name ? 'Update' : 'Rejected'} — ${item_label || ''}`.trim();

    const headerColor = isApproved ? '#16a34a' : '#dc2626';
    const bannerText = isApproved ? 'Approval Granted' : 'Approval Rejected';
    const introLine = isApproved
      ? `Good news — your ${item_type.toLowerCase()} has been approved and is ready to proceed.`
      : `Your ${item_type.toLowerCase()} was not approved. Please review the notes below and resubmit if needed.`;

    const body = `
      <div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#333;max-width:600px;margin:0 auto;">
        <div style="background:${headerColor};color:white;padding:20px 28px;border-radius:8px 8px 0 0;">
          <h2 style="margin:0;font-size:20px;">${bannerText}</h2>
          <p style="margin:4px 0 0;opacity:0.9;font-size:13px;">Tri Coast Renovations — Approval Update</p>
        </div>
        <div style="background:#ffffff;padding:24px 28px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px;">
          <p style="margin:0 0 16px;">${introLine}</p>
          <table style="width:100%;border-collapse:collapse;font-size:13px;margin:0 0 16px;">
            <tr style="background:#f9fafb;"><td style="padding:10px 14px;font-weight:600;width:40%;">Type</td><td style="padding:10px 14px;">${item_type || '—'}</td></tr>
            <tr><td style="padding:10px 14px;font-weight:600;">Reference</td><td style="padding:10px 14px;font-weight:700;">${item_label || '—'}</td></tr>
            ${customer_name ? `<tr style="background:#f9fafb;"><td style="padding:10px 14px;font-weight:600;">Customer</td><td style="padding:10px 14px;">${customer_name}</td></tr>` : ''}
            <tr><td style="padding:10px 14px;font-weight:600;">Decision</td><td style="padding:10px 14px;color:${headerColor};font-weight:700;">${isApproved ? 'Approved' : 'Rejected'}</td></tr>
            <tr style="background:#f9fafb;"><td style="padding:10px 14px;font-weight:600;">Reviewed By</td><td style="padding:10px 14px;">${reviewed_by || '—'}</td></tr>
          </table>
          ${notes ? `<div style="background:#f9fafb;border-left:3px solid ${headerColor};padding:12px 14px;margin:0 0 16px;font-size:13px;"><strong>Notes:</strong><br/>${notes}</div>` : ''}
          ${link_url ? `<div style="text-align:center;margin:20px 0;"><a href="${link_url}" style="display:inline-block;padding:12px 28px;background:#F26522;color:white;text-decoration:none;border-radius:8px;font-weight:700;font-size:14px;">Open in Tri Coast OS</a></div>` : ''}
          <p style="font-size:12px;color:#888;margin-top:20px;">This is an automated notification from Tri Coast OS. Log in to the app for full details.</p>
        </div>
      </div>
    `;

    await Promise.all([
      base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Tri Coast OS',
        to: requester_email,
        subject,
        body,
      }),
      base44.asServiceRole.entities.Notification.create({
        user_email: requester_email,
        type: isApproved ? 'approval_approved' : 'approval_rejected',
        message: `${item_type} ${item_label || ''}${customer_name ? ` (${customer_name})` : ''} ${isApproved ? 'approved' : 'rejected'}${reviewed_by ? ` by ${reviewed_by}` : ''}.`,
        read: false,
      }).catch((e: any) => console.error('notifyApprovalDecision: notification create failed:', e?.message || e)),
    ]);

    return Response.json({ success: true, notified: 1 });
  } catch (error) {
    console.error('notifyApprovalDecision error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}