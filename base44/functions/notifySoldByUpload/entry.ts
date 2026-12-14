import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

/**
 * New UI (branch new-ui), backend item B12 in docs/new-ui/backend-changes.md.
 *
 * A quote was marked Sold by uploading a contract signed on paper, instead of the customer
 * signing online. This tells the people who must review it: every admin, and the sales
 * managers for the quote's region (a manager with no regions set covers all of them).
 * Each gets an in-app notification and an email.
 *
 * The caller must be signed in. Everything shown comes from the stored quote, read by id
 * with service access; nothing in the request body is trusted except the quote id.
 */
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { quote_id } = await req.json().catch(() => ({}));
    if (!quote_id) return Response.json({ error: 'quote_id is required' }, { status: 400 });

    const quote = await base44.asServiceRole.entities.Quote.get(quote_id).catch(() => null);
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });
    // Only for a sale that is really waiting for review.
    if (quote.sold_review_status !== 'needs_review') {
      return Response.json({ success: true, notified: 0, skipped: 'This quote is not waiting for a sale review.' });
    }

    const [admins, salesManagers] = await Promise.all([
      base44.asServiceRole.entities.User.filter({ role: 'admin' }),
      base44.asServiceRole.entities.User.filter({ role: 'sales_manager' }),
    ]);
    const region = quote.region || '';
    const managers = salesManagers.filter((m) => {
      const managed = m.managed_regions || [];
      return managed.length === 0 || !region || managed.includes(region);
    });
    // One notice per person, and not to the person who did the upload.
    const seen = new Set<string>();
    const uploader = String(quote.sold_review_requested_by || user.email || '').toLowerCase();
    const recipients = [...admins, ...managers].filter((r) => {
      const e = String(r.email || '').toLowerCase();
      if (!e || e === uploader || seen.has(e)) return false;
      seen.add(e);
      return true;
    });

    const url = `${req.headers.get('origin') || 'https://app.base44.com'}/quote-preview/${quote_id}`;
    const who = quote.signed_contract_uploaded_by || user.full_name || user.email;
    const total = typeof quote.total === 'number' ? `$${quote.total.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '';
    const body = `
      <div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#333;">
        <h2 style="color:#1B2A4A;">A sale needs your review</h2>
        <p>Quote <strong>${esc(quote.quote_number)}</strong> for <strong>${esc(quote.customer_name)}</strong> was marked <strong>Sold</strong> by uploading a contract signed on paper. The customer did not sign online.</p>
        <table style="border-collapse:collapse;width:100%;margin:16px 0;">
          <tr><td style="padding:6px 12px;background:#f6f7f8;font-weight:600;width:40%;">Uploaded by</td><td style="padding:6px 12px;">${esc(who)}</td></tr>
          <tr><td style="padding:6px 12px;background:#f6f7f8;font-weight:600;">Consultant</td><td style="padding:6px 12px;">${esc(quote.sales_rep_name)}</td></tr>
          ${total ? `<tr><td style="padding:6px 12px;background:#f6f7f8;font-weight:600;">Total</td><td style="padding:6px 12px;">${esc(total)}</td></tr>` : ''}
          ${region ? `<tr><td style="padding:6px 12px;background:#f6f7f8;font-weight:600;">Region</td><td style="padding:6px 12px;">${esc(region)}</td></tr>` : ''}
        </table>
        <p>Please open the quote, look at the uploaded contract, and confirm the sale or flag it.</p>
        <div style="text-align:center;margin:24px 0;">
          <a href="${url}" style="display:inline-block;padding:12px 28px;background:#F26522;color:white;text-decoration:none;border-radius:8px;font-weight:700;font-size:15px;">Review this sale</a>
        </div>
      </div>`;

    let notified = 0;
    await Promise.all(recipients.map(async (r) => {
      await Promise.all([
        base44.asServiceRole.integrations.Core.SendEmail({
          to: r.email,
          subject: `Sale to review: ${quote.quote_number} (${quote.customer_name}) was marked sold by an uploaded contract`,
          body,
        }).catch((e) => console.error('notifySoldByUpload: email failed', e?.message || e)),
        base44.asServiceRole.entities.Notification.create({
          user_email: r.email,
          type: 'approval',
          message: `${who} marked quote ${quote.quote_number} (${quote.customer_name}) as Sold by uploading a paper contract. Please review it.`,
          quote_id,
          quote_number: quote.quote_number,
          read: false,
        }).catch((e) => console.error('notifySoldByUpload: notification failed', e?.message || e)),
      ]);
      notified += 1;
    }));

    return Response.json({ success: true, notified });
  } catch (error) {
    console.error('notifySoldByUpload error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});
