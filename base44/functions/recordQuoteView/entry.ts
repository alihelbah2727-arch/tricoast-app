import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

const APP_URL = 'https://tricoast-os.com';
const LOGO_URL = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/7d79be8af_download6.png';
// One alert per quote per viewer inside this window, so a customer refreshing the
// page or collapsing/expanding the quote does not email the consultant again.
const ALERT_WINDOW_MINUTES = 30;
// Anyone at the company domain is staff, never a customer.
const STAFF_EMAIL_DOMAIN = 'tricoastrenos.com';

const esc = (v: any) => String(v ?? '').replace(/[&<>"']/g, (c: string) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as any
)[c]);

const money = (n: any) => (Number.isFinite(Number(n)) ? '$' + Number(n).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');

function torontoTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-CA', {
    timeZone: 'America/Toronto',
    weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

function isStaffEmail(email: string) {
  return String(email || '').toLowerCase().trim().endsWith('@' + STAFF_EMAIL_DOMAIN);
}

function buildAlertHtml(quote: any, view: any) {
  const quoteNumber = esc(quote.quote_number || view.quote_number || 'Quote');
  const customer = esc(quote.customer_name || 'Customer');
  const viewedAt = esc(torontoTime(view.view_start || new Date().toISOString()));
  const viewer = esc(view.viewer_name && view.viewer_name !== 'Customer' ? view.viewer_name : (quote.customer_name || 'Customer'));
  const total = money(quote.total);
  const quoteLink = `${APP_URL}/quote/${quote.id}`;
  const engagementLink = `${APP_URL}/quote-engagement`;

  const row = (label: string, value: string) => `
    <tr>
      <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#6a7181;font-weight:700;width:130px;vertical-align:top;">${label}</td>
      <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:15px;color:#141d2e;font-weight:600;">${value}</td>
    </tr>`;

  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f6f7f9;font-family:'Inter',Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f7f9;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;">
        <tr>
          <td style="background:#f35f20;padding:18px 32px;">
            <img src="${LOGO_URL}" alt="Tri Coast" height="34" style="display:inline-block;vertical-align:middle;border:0;" />
            <span style="display:inline-block;vertical-align:middle;margin-left:10px;font-size:15px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#000000;">Tri Coast OS</span>
          </td>
        </tr>
        <tr>
          <td style="padding:32px 32px 8px;">
            <div style="font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#f35f20;font-weight:800;">Quote engagement</div>
            <h1 style="margin:8px 0 6px;font-size:26px;line-height:1.2;color:#141d2e;font-weight:800;">Your quote was just opened</h1>
            <p style="margin:0;font-size:15px;line-height:1.6;color:#6a7181;">${customer} opened quote ${quoteNumber}. A good moment to follow up.</p>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 32px 8px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
              ${row('Customer', customer)}
              ${row('Quote', quoteNumber)}
              ${row('Viewed at', viewedAt + ' (ET)')}
              ${row('Viewer', viewer)}
              ${total ? row('Quote total', esc(total)) : ''}
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:20px 32px 32px;">
            <a href="${quoteLink}" style="display:inline-block;background:#f35f20;color:#000000;text-decoration:none;font-size:14px;font-weight:800;padding:13px 24px;border-radius:10px;">Open the quote</a>
            <a href="${engagementLink}" style="display:inline-block;margin-left:10px;color:#141d2e;text-decoration:underline;font-size:14px;font-weight:600;padding:13px 4px;">Quote engagement</a>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 32px;background:#f6f7f9;border-top:1px solid #e5e7eb;font-size:12px;color:#6a7181;">
            Sent automatically when a customer opens a quote. One alert per quote per customer every ${ALERT_WINDOW_MINUTES} minutes.
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const { quote_id, quote_number, action, session_id, view_start, view_end, viewer_name, viewer_email, view_type } = await req.json().catch(() => ({}));

    if (!quote_id) {
      return Response.json({ error: 'quote_id is required' }, { status: 400 });
    }

    // Try to get authenticated user — but don't require it (public customers are unauthenticated)
    let user: any = null;
    try { user = await base44.auth.me(); } catch (_) {}

    const resolvedViewerEmail = viewer_email || user?.email || 'anonymous';
    const resolvedViewerName = viewer_name || user?.full_name || user?.email || 'Customer';
    const resolvedViewType = view_type === 'contract' ? 'contract' : 'quote';

    if ((action === 'end' || action === 'heartbeat') && session_id) {
      const records = await base44.asServiceRole.entities.QuoteView.filter({ session_id });
      if (records.length > 0) {
        const record = records[0];
        const start = new Date(record.view_start || view_start);
        const end = new Date(view_end || new Date().toISOString());
        const rawDuration = Math.round((end.getTime() - start.getTime()) / 1000);
        // Cap at 30 minutes (1800s) — anything longer is likely a stale tab, not real engagement
        const duration_seconds = Math.max(0, Math.min(rawDuration, 1800));
        await base44.asServiceRole.entities.QuoteView.update(record.id, {
          view_end: end.toISOString(),
          duration_seconds,
        });
      }
      return Response.json({ success: true });
    }

    // A repeated 'start' for a session that is already tracked is a duplicate
    // event, not a second visit: it must not add a view row or another alert.
    if (session_id) {
      const existingRows = await base44.asServiceRole.entities.QuoteView.filter({ session_id });
      if (existingRows && existingRows.length > 0) return Response.json({ success: true, duplicate: true });
    }

    // action = 'start' or legacy — create a new record
    const view = await base44.asServiceRole.entities.QuoteView.create({
      quote_id,
      quote_number: quote_number || '',
      viewer_email: resolvedViewerEmail,
      viewer_name: resolvedViewerName,
      session_id: session_id || null,
      view_start: view_start || new Date().toISOString(),
      view_type: resolvedViewType,
    });

    // ── Consultant alert ─────────────────────────────────────────────────────
    // Sent only after the customer's view has been recorded, and only for a real
    // customer opening the quote: staff previews and contract-page views are
    // tracked but never emailed, and a viewer already alerted about this quote
    // inside the window is not alerted again. The alert can never fail the view.
    let alerted = false;
    try {
      const internalView = !!user || isStaffEmail(resolvedViewerEmail);
      if (resolvedViewType === 'quote' && !internalView) {
        const quoteRows = await base44.asServiceRole.entities.Quote.filter({ id: quote_id });
        const quote = (quoteRows && quoteRows[0]) || null;
        const recipient = String(quote?.sales_rep_email || '').trim();
        if (quote && recipient.includes('@')) {
          const recent = await base44.asServiceRole.entities.QuoteView.filter({ quote_id, viewer_email: resolvedViewerEmail });
          const cutoff = Date.now() - ALERT_WINDOW_MINUTES * 60 * 1000;
          const alertedRecently = recent.some((r: any) =>
            r.id !== view.id
            && r.view_type !== 'contract'
            && new Date(r.created_date || r.view_start || 0).getTime() >= cutoff);
          if (!alertedRecently) {
            const quoteNumber = quote.quote_number || quote_number || 'your quote';
            await base44.asServiceRole.integrations.Core.SendEmail({
              to: recipient,
              from_name: 'Tri Coast OS',
              subject: `Quote ${quoteNumber} was just opened — ${quote.customer_name || 'customer'}`,
              html: buildAlertHtml(quote, view),
              category: 'transactional',
            });
            alerted = true;
          }
        }
      }
    } catch (alertError: any) {
      console.error('Quote view alert failed:', alertError?.message || String(alertError));
    }

    return Response.json({ success: true, alerted });
  } catch (error: any) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}