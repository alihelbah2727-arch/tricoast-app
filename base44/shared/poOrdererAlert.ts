import { getNotificationCCEmails } from './getNotificationCCEmails.ts';

/**
 * Alert PO orderers (purchasing) that an add-on was created for a parent
 * quote and may need materials ordered. Sends in-app Notifications to every
 * po_orderer user plus an immediate styled email, and a CC copy to the
 * global notification_cc_emails list. All failures are swallowed so the
 * calling flow (e.g. createAfsAddon) never breaks.
 *
 * kind: 'afs'      → AFS Add-on created (price adjustment after signing)
 * kind: 'materials' → Material add-on created (child quote carrying materials)
 */
export async function sendAddonPoAlert(
  base44: any,
  opts: {
    addonQuote: any;
    parentQuote: any;
    kind: 'afs' | 'materials';
    summary: string;
  }
): Promise<void> {
  const { addonQuote, parentQuote, kind, summary } = opts;
  if (!addonQuote) return;

  let recipients: any[] = [];
  try {
    recipients = await base44.asServiceRole.entities.User.filter({ role: 'po_orderer' });
  } catch (e) {
    console.error('sendAddonPoAlert: failed to fetch po_orderers', e?.message);
    return;
  }
  if (!recipients || recipients.length === 0) return;

  const addonNumber = addonQuote.quote_number || addonQuote.id || '';
  const parentNumber = parentQuote?.quote_number || addonQuote.parent_quote_id || '';
  const customerName = parentQuote?.customer_name || addonQuote.customer_name || '';
  const kindLabel = kind === 'afs' ? 'AFS Add-on' : 'Material Add-on';

  const inAppMessage =
    `${kindLabel} created on parent ${parentNumber} — Add-on ${addonNumber}` +
    (customerName ? ` (${customerName})` : '') +
    `: ${summary.split('\n')[0]}`;

  // In-app notifications
  await Promise.all(
    recipients.map((u: any) =>
      base44.asServiceRole.entities.Notification.create({
        user_email: u.email,
        type: 'po_message',
        message: inAppMessage,
        quote_id: addonQuote.id,
        quote_number: addonNumber,
        read: false,
      }).catch(() => {})
    )
  );

  const subject = `[${kindLabel}] Parent ${parentNumber} → Add-on ${addonNumber} — review for PO ordering`;
  const body = buildAddonEmail(kindLabel, parentQuote, addonQuote, summary);

  // Immediate emails to PO orderers
  await Promise.all(
    recipients.map((u: any) =>
      base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Tri Coast Renovations',
        to: u.email,
        subject,
        body,
      }).catch(() => {})
    )
  );

  // Global CC copies
  let ccEmails: string[] = [];
  try {
    ccEmails = await getNotificationCCEmails(base44);
  } catch {}
  await Promise.all(
    ccEmails.map((email: string) =>
      base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Tri Coast Renovations',
        to: email,
        subject: `[CC] ${subject}`,
        body: `<p>${summary.split('\n')[0]}</p>${body}`,
      }).catch(() => {})
    )
  );

  // Line-item summary for the addon quote (currently unused but kept for parity)
  return;
}

function buildAddonEmail(kindLabel: string, parentQuote: any, addonQuote: any, summary: string): string {
  const rows: [string, string][] = [
    ['Parent Quote', parentQuote?.quote_number || '—'],
    ['Add-on Quote', addonQuote.quote_number || '—'],
    ['Customer', parentQuote?.customer_name || addonQuote.customer_name || '—'],
    ['Renovation Type', addonQuote.renovation_type || parentQuote?.renovation_type || '—'],
    ['Region', parentQuote?.region || addonQuote.region || '—'],
    ['Sales Rep', parentQuote?.sales_rep_name || addonQuote.sales_rep_name || '—'],
  ];
  return `<div style="font-family:Inter,sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;">
  <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
    <h2 style="color:white;margin:0;font-size:18px;">${kindLabel} — PO Ordering Action Needed</h2>
    <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Tri Coast Renovations — Purchasing Notification</p>
  </div>
  <div style="background:white;padding:24px 28px;border:1px solid #e5e7eb;border-top:none;">
    <p style="margin:0 0 16px;font-size:14px;color:#374151;">A new ${kindLabel.toLowerCase()} has been created for a job and purchasing should review whether materials need ordering:</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;">
      ${rows
        .map(
          (r, i) =>
            `<tr style="${i % 2 ? 'background:#f9fafb;' : ''}"><td style="padding:8px 12px;color:#6b7280;font-weight:600;width:40%;">${r[0]}</td><td style="padding:8px 12px;">${r[1]}</td></tr>`
        )
        .join('')}
    </table>
    <p style="margin:16px 0 8px;font-size:13px;color:#6b7280;font-weight:600;">Summary</p>
    <p style="margin:0;font-size:13px;color:#374151;white-space:pre-line;border-left:3px solid #ea580c;padding-left:12px;">${escapeHtml(summary)}</p>
    <p style="margin:20px 0 0;font-size:13px;color:#6b7280;"><a href="https://tricoast-os.com/material-orders" style="color:#ea580c;font-weight:600;text-decoration:none;">Go to Material Orders →</a></p>
  </div>
  <div style="background:#f8f9fa;padding:12px 28px;border-radius:0 0 8px 8px;border:1px solid #e5e7eb;border-top:none;font-size:11px;color:#9ca3af;text-align:center;">Tri Coast Renovations • Automated Notification</div>
</div>`;
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>');
}