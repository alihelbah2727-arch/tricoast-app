import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { LIFECYCLE_ARCHIVED, LIFECYCLE_TRASHED } from '../../shared/quoteLifecycle.ts';

// A consultant asks an admin to reactivate an auto-archived (or trashed) quote.
// The request is stored as a Pending QuoteReactivationRequest and reviewed on the
// Approvals page. Consultants never reactivate a quote themselves; only one
// Pending request may exist per quote.
//
// Body: { quote_id: string, reason?: string }
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e?.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const quoteId = typeof body?.quote_id === 'string' ? body.quote_id.trim() : '';
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 2000) : '';
    if (!quoteId) return Response.json({ error: 'quote_id is required' }, { status: 400 });

    // Read as the signed-in user so a consultant can only request quotes they can see.
    const quote = await base44.entities.Quote.get(quoteId).catch((e: any) =>
      e?.status === 404 ? null : Promise.reject(e)
    );
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });
    if (quote.lifecycle_state !== LIFECYCLE_ARCHIVED && quote.lifecycle_state !== LIFECYCLE_TRASHED) {
      return Response.json({ error: 'Quote is not archived' }, { status: 400 });
    }

    const existingPage = await base44.asServiceRole.entities.QuoteReactivationRequest.filter(
      { quote_id: quoteId, status: 'Pending' },
      '-created_date',
      5
    );
    const existing = Array.isArray(existingPage) ? existingPage : existingPage?.items || [];
    if (existing.length > 0) {
      return Response.json(
        { error: 'A reactivation request for this quote is already pending review.' },
        { status: 409 }
      );
    }

    const request = await base44.entities.QuoteReactivationRequest.create({
      quote_id: quoteId,
      quote_number: quote.quote_number || '',
      customer_name: quote.customer_name || '',
      region: quote.region || '',
      renovation_type: quote.renovation_type || '',
      quote_total: quote.total || 0,
      lifecycle_state: quote.lifecycle_state,
      sales_rep_email: quote.sales_rep_email || '',
      sales_rep_name: quote.sales_rep_name || '',
      requested_by_email: user.email,
      requested_by_name: user.full_name || user.email,
      reason,
      status: 'Pending',
    });

    // Notify the approvers: every admin and sales manager gets an email and an
    // in-app notification so the request is seen on the Approvals page without
    // anyone having to open the tab. A failed notification never blocks the
    // request itself.
    try {
      const [admins, managers] = await Promise.all([
        base44.asServiceRole.entities.User.filter({ role: 'admin' }),
        base44.asServiceRole.entities.User.filter({ role: 'sales_manager' }),
      ]);
      const recipients = [...(admins || []), ...(managers || [])];
      const seen = new Set<string>();
      const origin = req.headers.get('origin') || 'https://tricoast-os.base44.app';
      const approvalsUrl = `${origin}/approvals`;
      const requester = request.requested_by_name || request.requested_by_email;
      const money = Number(request.quote_total || 0).toLocaleString('en-CA', { style: 'currency', currency: 'CAD' });

      const html = `
        <div style="font-family:Inter,Arial,sans-serif;background:#f6f7f9;padding:24px;">
          <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;">
            <div style="background:#f35f20;padding:16px 24px;color:#000000;font-weight:700;font-size:16px;">Tri Coast OS</div>
            <div style="padding:24px;color:#141d2e;font-size:14px;line-height:1.6;">
              <h2 style="margin:0 0 8px;font-size:20px;color:#141d2e;">Quote Reactivation Request</h2>
              <p style="margin:0 0 16px;color:#6a7181;">
                <strong style="color:#141d2e;">${requester}</strong> is asking to reactivate an auto-archived quote.
              </p>
              <table style="border-collapse:collapse;width:100%;font-size:14px;">
                <tr><td style="padding:8px 12px;background:#f6f7f9;font-weight:600;width:40%;">Quote</td><td style="padding:8px 12px;">${request.quote_number || ''}</td></tr>
                <tr><td style="padding:8px 12px;background:#f6f7f9;font-weight:600;">Customer</td><td style="padding:8px 12px;">${request.customer_name || ''}</td></tr>
                <tr><td style="padding:8px 12px;background:#f6f7f9;font-weight:600;">Quote Total</td><td style="padding:8px 12px;">${money}</td></tr>
                <tr><td style="padding:8px 12px;background:#f6f7f9;font-weight:600;">Sales Rep</td><td style="padding:8px 12px;">${request.sales_rep_name || request.sales_rep_email || ''}</td></tr>
                ${request.region ? `<tr><td style="padding:8px 12px;background:#f6f7f9;font-weight:600;">Region</td><td style="padding:8px 12px;">${request.region}</td></tr>` : ''}
                ${reason ? `<tr><td style="padding:8px 12px;background:#f6f7f9;font-weight:600;">Reason</td><td style="padding:8px 12px;">${reason}</td></tr>` : ''}
              </table>
              <div style="text-align:center;margin:24px 0 8px;">
                <a href="${approvalsUrl}" style="display:inline-block;padding:12px 28px;background:#f35f20;color:#000000;text-decoration:none;border-radius:10px;font-weight:700;font-size:15px;">
                  Review Request
                </a>
              </div>
              <p style="font-size:12px;color:#6a7181;margin:0;">Open the Approvals page &rsaquo; Reactivation Requests to approve or decline.</p>
            </div>
          </div>
        </div>
      `;

      await Promise.all(recipients.map(async (recipient: any) => {
        const email = String(recipient?.email || '').trim().toLowerCase();
        if (!email || seen.has(email)) return;
        seen.add(email);
        await Promise.all([
          base44.asServiceRole.integrations.Core.SendEmail({
            to: email,
            subject: `Reactivation Request — ${request.quote_number || quoteId} (${request.customer_name || ''})`,
            body: html,
          }),
          base44.asServiceRole.entities.Notification.create({
            user_email: email,
            type: 'pending_approval',
            message: `${requester} requested reactivation of quote ${request.quote_number || ''} for ${request.customer_name || ''}.`,
            quote_id: quoteId,
            quote_number: request.quote_number || '',
            read: false,
          }),
        ]);
      }));
    } catch (notifyError: any) {
      console.error('requestQuoteReactivation notify error:', notifyError);
    }

    return Response.json({ success: true, request });
  } catch (error: any) {
    console.error('requestQuoteReactivation error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}