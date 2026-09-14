import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';

// Allowed roles that may fulfil / cancel a material request (purchasing side).
const ALLOWED_ROLES = ['admin', 'po_orderer', 'purchasing'];

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    if (!ALLOWED_ROLES.includes(user.role)) {
      return Response.json({ error: 'Only purchasing roles may update request status' }, { status: 403 });
    }

    const body = await req.json();
    const { request_id, status } = body;

    if (!request_id || !['fulfilled', 'cancelled'].includes(status)) {
      return Response.json({ error: 'request_id and a valid status (fulfilled|cancelled) are required' }, { status: 400 });
    }

    const existing = await base44.asServiceRole.entities.MaterialRequest.get(request_id);
    if (!existing) return Response.json({ error: 'Material request not found' }, { status: 404 });

    if (existing.status !== 'pending') {
      return Response.json({ error: `Request is already ${existing.status}` }, { status: 409 });
    }

    const patch = {
      status,
      fulfilled_by_email: status === 'fulfilled' ? user.email : null,
      fulfilled_at: status === 'fulfilled' ? new Date().toISOString() : null,
    };

    await base44.asServiceRole.entities.MaterialRequest.update(request_id, patch);

    // Notify the requesting PM (in-app + email) — best-effort, never fail the update.
    const pmEmail = existing.requested_by_email;
    const pmName = existing.requested_by_name || pmEmail;
    const verb = status === 'fulfilled' ? 'fulfilled' : 'cancelled';
    const inAppMessage = `Your material request for "${existing.material_name}" on job ${existing.quote_number} (${existing.customer_name}) has been ${verb} by purchasing${status === 'fulfilled' ? '' : ' — please resubmit if still needed'}.`;

    if (pmEmail) {
      try {
        await base44.asServiceRole.entities.Notification.create({
          user_email: pmEmail,
          type: 'po_message',
          message: inAppMessage,
          quote_id: existing.quote_id,
          quote_number: existing.quote_number,
          line_item_name: existing.material_name,
          read: false,
        });
      } catch (e) {
        console.error('notification create failed:', e?.message);
      }

      try {
        const html = buildEmail({
          pmName,
          materialName: existing.material_name,
          quantity: existing.quantity,
          qtyUnit: existing.qty_unit,
          quoteNumber: existing.quote_number,
          customerName: existing.customer_name,
          neededBy: existing.needed_by_date || null,
          notes: existing.notes || '',
          status,
          actorName: user.full_name || user.email,
        });
        await base44.asServiceRole.integrations.Core.SendEmail({
          from_name: 'Tri Coast Renovations',
          to: pmEmail,
          subject: `[Material Request ${status === 'fulfilled' ? 'Fulfilled' : 'Cancelled'}] ${existing.material_name} — Job ${existing.quote_number}`,
          body: html,
        });
      } catch (e) {
        console.error('notify email failed:', e?.message);
      }
    }

    return Response.json({ status: 'success', request_id, new_status: status });
  } catch (error) {
    console.error('updateMaterialRequestStatus error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}

function buildEmail({ pmName, materialName, quantity, qtyUnit, quoteNumber, customerName, neededBy, notes, status, actorName }) {
  const isFulfilled = status === 'fulfilled';
  const titleColor = isFulfilled ? '#059669' : '#6b7280';
  const badgeBg = isFulfilled ? '#d1fae5' : '#f1f5f9';
  const badgeText = isFulfilled ? '#047857' : '#475569';

  return `<div style="font-family:Inter,sans-serif;max-width:560px;margin:0 auto;color:#1a1a1a;">
  <div style="background:#1B2A4A;padding:18px 26px;border-radius:8px 8px 0 0;">
    <h2 style="color:white;margin:0;font-size:17px;">Material Request ${isFulfilled ? 'Fulfilled' : 'Cancelled'}</h2>
    <p style="color:#ccc;margin:4px 0 0;font-size:12px;">Tri Coast Renovations — Purchasing Update</p>
  </div>
  <div style="background:white;padding:22px 26px;border:1px solid #e5e7eb;border-top:none;">
    <p style="margin:0 0 14px;font-size:14px;color:#374151;">Hi ${pmName || 'there'},</p>
    <p style="margin:0 0 14px;font-size:14px;color:#374151;">Your material request has been <strong style="color:${titleColor};">${isFulfilled ? 'fulfilled' : 'cancelled'}</strong> by purchasing${isFulfilled ? '.' : '. Please resubmit if the material is still needed.'}</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;margin-bottom:14px;">
      <tr style="background:#f9fafb;"><td style="padding:8px 12px;color:#6b7280;font-weight:600;width:35%;">Material</td><td style="padding:8px 12px;">${materialName}</td></tr>
      <tr><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Quantity</td><td style="padding:8px 12px;">${quantity} ${qtyUnit || ''}</td></tr>
      <tr style="background:#f9fafb;"><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Job</td><td style="padding:8px 12px;">${quoteNumber}</td></tr>
      <tr><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Customer</td><td style="padding:8px 12px;">${customerName || '—'}</td></tr>
      ${neededBy ? `<tr style="background:#f9fafb;"><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Needed By</td><td style="padding:8px 12px;">${neededBy}</td></tr>` : ''}
      <tr><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Updated By</td><td style="padding:8px 12px;">${actorName}</td></tr>
    </table>
    ${notes ? `<p style="margin:0 0 14px;font-size:13px;color:#6b7280;"><strong>Your note:</strong> ${notes}</p>` : ''}
    <p style="margin:16px 0 0;font-size:13px;color:#6b7280;"><a href="https://tricoast-os.base44.app/project-manager" style="color:#ea580c;font-weight:600;text-decoration:none;">View your jobs →</a></p>
  </div>
  <div style="background:#f8f9fa;padding:10px 26px;border-radius:0 0 8px 8px;border:1px solid #e5e7eb;border-top:none;font-size:11px;color:#9ca3af;text-align:center;">Tri Coast Renovations • Automated Notification</div>
</div>`;
}