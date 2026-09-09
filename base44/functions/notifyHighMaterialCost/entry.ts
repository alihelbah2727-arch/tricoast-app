import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const MATERIAL_COST_THRESHOLD = 0.30; // 30%

async function sendResendEmail(to: string[], subject: string, html: string) {
  if (!RESEND_API_KEY || to.length === 0) return;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: 'Tri Coast Renovations <noreply@tricoast-os.com>', to, subject, html }),
  });
  if (!res.ok) {
    const err = await res.text();
    console.error('Resend error:', err);
  }
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { event, data, old_data } = await req.json();

    if (event.entity_name !== 'Quote') {
      return Response.json({ skipped: 'Not a Quote event' });
    }

    // Only alert on sold jobs
    const soldStatuses = ['Sold', 'Sold Paid in Full'];
    if (!soldStatuses.includes(data.status)) {
      return Response.json({ skipped: `Quote status is '${data.status}' — only alerting on sold jobs` });
    }

    const materialsMarkup = data.materials_markup || 0;
    // Use subtotal before markup so the 30% threshold applies to raw material cost only
    const subtotalBeforeMarkup = (data.subtotal || 0) - materialsMarkup;

    // Skip if subtotal is zero (avoid division by zero / unset quotes)
    if (subtotalBeforeMarkup <= 0) {
      return Response.json({ skipped: 'Subtotal (before markup) is zero' });
    }

    // Net material cost = raw material cost (allowance/unit_price × qty) before the
    // 55% retail markup. Quote.material_total is the marked-up retail value, so we
    // recompute net cost from the MaterialLineItem records to flag on true cost.
    const lineItems = await base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: data.id });
    let rawMaterialTotal = 0;
    let creditMaterialTotal = 0;
    for (const m of lineItems) {
      const qty = m.quantity || 1;
      if ((m.unit_price || 0) < 0) {
        creditMaterialTotal += (m.unit_price || 0) * qty;
      } else {
        const unitVal = (m.unit_price || 0) > 0 ? (m.unit_price || 0) : (m.material_allowance || 0);
        rawMaterialTotal += unitVal * qty;
      }
    }
    const netMaterialCost = rawMaterialTotal + creditMaterialTotal;
    const ratio = netMaterialCost / subtotalBeforeMarkup;

    // Only flag if ratio exceeds threshold
    if (ratio <= MATERIAL_COST_THRESHOLD) {
      return Response.json({ skipped: `Net material ratio ${(ratio * 100).toFixed(1)}% is within threshold` });
    }

    // Avoid re-flagging floods on rapid autosaves: skip when the quote's financials
    // (subtotal + retail material_total) are unchanged from the prior update, since
    // unchanged financials mean the net cost didn't move either.
    if (
      (old_data?.subtotal || 0) === (data.subtotal || 0) &&
      (old_data?.material_total || 0) === (data.material_total || 0)
    ) {
      return Response.json({ skipped: 'Quote financials unchanged; no re-notify' });
    }

    const quoteNumber = data.quote_number || 'N/A';
    const customerName = data.customer_name || 'N/A';
    const salesRepName = data.sales_rep_name || 'N/A';
    const renovationType = data.renovation_type || 'N/A';
    const pct = (ratio * 100).toFixed(1);
    const materialFmt = `$${netMaterialCost.toFixed(2)}`;
    const subtotalFmt = `$${subtotalBeforeMarkup.toFixed(2)}`;
    const totalFmt = `$${(data.total || 0).toFixed(2)}`;

    // Get Finance and Admin users
    const allUsers = await base44.asServiceRole.entities.User.list();
    const notifyUsers = allUsers.filter(u => u.role === 'finance' || u.role === 'admin');
    const eligibleNotifyUsers = await filterRecipientsByNotificationRule(base44, 'high_material_cost', notifyUsers);
    const financeAdminEmails = eligibleNotifyUsers.map(u => u.email).filter(Boolean);

    // Create in-app notifications
    await Promise.all(eligibleNotifyUsers.map(u =>
      base44.asServiceRole.entities.Notification.create({
        user_email: u.email,
        quote_id: data.id,
        quote_number: quoteNumber,
        type: 'po_message',
        message: `⚠️ High material cost alert: Quote ${quoteNumber} (${customerName}) — net material cost is ${pct}% of subtotal (${materialFmt} / ${subtotalFmt}). Finance review required.`,
        read: false,
      })
    ));

    // Send email to Finance & Admin
    if (eligibleNotifyUsers.length > 0 && financeAdminEmails.length > 0) {
      await sendResendEmail(
        financeAdminEmails,
        `⚠️ High Material Cost Alert: Quote ${quoteNumber} — ${customerName}`,
        `<html>
        <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
          <div style="max-width: 680px; margin: 0 auto; padding: 20px;">
            <div style="background: #dc2626; color: white; padding: 20px; border-radius: 8px 8px 0 0;">
              <h1 style="margin: 0; font-size: 22px;">⚠️ High Material Cost Alert</h1>
              <p style="margin: 6px 0 0 0; opacity: 0.9;">Finance & Admin Review Required</p>
            </div>
            <div style="background: #f8f9fa; padding: 28px; border: 1px solid #e9ecef; border-top: none;">
              <div style="background: #fff5f5; border: 1px solid #fca5a5; border-radius: 6px; padding: 16px; margin-bottom: 20px;">
                <strong style="color: #dc2626;">Net material cost for Quote ${quoteNumber} has exceeded 30% of the job subtotal.</strong><br/>
                <span style="color: #666; font-size: 14px; margin-top: 4px; display: block;">This quote has been automatically flagged and requires your review.</span>
              </div>

              <div style="background: white; padding: 20px; border-radius: 6px; border: 1px solid #e9ecef;">
                <h2 style="margin: 0 0 16px 0; color: #1B2A4A; font-size: 18px;">Quote Summary</h2>
                <table style="width: 100%; border-collapse: collapse;">
                  <tr>
                    <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Quote Number:</strong></td>
                    <td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee; font-family: monospace;">${quoteNumber}</td>
                  </tr>
                  <tr>
                    <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Customer:</strong></td>
                    <td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${customerName}</td>
                  </tr>
                  <tr>
                    <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Sales Rep:</strong></td>
                    <td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${salesRepName}</td>
                  </tr>
                  <tr>
                    <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Renovation Type:</strong></td>
                    <td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${renovationType}</td>
                  </tr>
                  <tr>
                    <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Job Subtotal (excl. markup):</strong></td>
                    <td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${subtotalFmt}</td>
                  </tr>
                  <tr>
                    <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Net Material Cost:</strong></td>
                    <td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee; color: #dc2626; font-weight: bold;">${materialFmt}</td>
                  </tr>
                  <tr>
                    <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Net Material % of Subtotal (excl. markup):</strong></td>
                    <td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee; color: #dc2626; font-weight: bold; font-size: 18px;">${pct}%</td>
                  </tr>
                  <tr>
                    <td style="padding: 10px 0; color: #666;"><strong>Project Total (incl. tax):</strong></td>
                    <td style="padding: 10px 0; text-align: right; font-weight: bold;">${totalFmt}</td>
                  </tr>
                </table>
              </div>

              <div style="margin-top: 20px; padding: 16px; background: #fffbeb; border-radius: 6px; border-left: 4px solid #f59e0b;">
                <strong style="color: #92400e;">Action Required:</strong>
                <ul style="margin: 8px 0 0 0; padding-left: 20px; color: #333; line-height: 2;">
                  <li>Review the material line items for this quote</li>
                  <li>Verify pricing accuracy and markup</li>
                  <li>Approve or adjust before project proceeds</li>
                </ul>
              </div>
            </div>
            <div style="background: #1B2A4A; color: white; padding: 14px; border-radius: 0 0 8px 8px; text-align: center; font-size: 12px;">
              <p style="margin: 0;">Auto-generated alert from Tri Coast Renovations CRM</p>
            </div>
          </div>
        </body>
        </html>`
      );
    }

    // Send to global CC emails
    const ccEmails = await getNotificationCCEmails(base44);
    if (ccEmails.length > 0) {
      await sendResendEmail(
        ccEmails,
        `[CC] ⚠️ High Material Cost Alert: Quote ${quoteNumber} — ${customerName}`,
        `<p>High material cost alert for Quote ${quoteNumber} (${customerName}): net material cost is ${pct}% of subtotal (${materialFmt} / ${subtotalFmt}). Finance review required.</p><p style="color:#888;font-size:12px;">This is a CC copy of an automated Tri Coast notification.</p>`
      );
    }

    console.log(`High material cost alert sent for Quote ${quoteNumber}: net ${pct}% (${materialFmt} / ${subtotalFmt})`);
    return Response.json({
      success: true,
      quote_number: quoteNumber,
      material_pct: pct,
      flagged: true,
      notified: financeAdminEmails.length,
    });

  } catch (error) {
    console.error('notifyHighMaterialCost error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});