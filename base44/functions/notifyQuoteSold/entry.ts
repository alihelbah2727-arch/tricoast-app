import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';
import { buildContractHTMLForQuote } from '../../shared/contractBuilders.ts';
import { localizeQuoteServicesFr } from '../../shared/catalogFrench.ts';
import { htmlToPdfBase64 } from '../../shared/pdfEmail.ts';
import { schedulingUserCoversDistrict } from '../../shared/districtRecipients.ts';

async function sendResendEmail(to: string[], subject: string, html: string, attachments?: any[]) {
  const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
  if (!RESEND_API_KEY || to.length === 0) return;
  const payload: any = { from: 'Tri Coast Renovations <noreply@tricoast-os.com>', to, subject, html };
  if (attachments && attachments.length > 0) payload.attachments = attachments;
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { event, data, old_data } = await req.json();

    // Only trigger on status change to 'Sold'
    if (event.type !== 'update' || event.entity_name !== 'Quote') {
      return Response.json({ skipped: 'Not a quote update' });
    }

    const newStatus = data.status;
    const oldStatus = old_data?.status;

    // Only send if status changed to 'Sold' (not if it was already 'Sold')
    if (newStatus !== 'Sold' || oldStatus === 'Sold') {
      return Response.json({ skipped: 'Status not changed to Sold' });
    }

    // Stamp the actual sold date (YYYY-MM-DD) if not already populated,
    // so finance/scheduling filters and reports can use the real sale date
    // rather than the original quote_date.
    try {
      const quoteId = data?.id;
      if (quoteId && !(data as any)?.sold_date) {
        const today = new Date().toISOString().slice(0, 10);
        await base44.asServiceRole.entities.Quote.update(quoteId, { sold_date: today });
        console.log(`Stamped sold_date ${today} on quote ${quoteId}`);
      }
    } catch (err) {
      console.error('Failed to stamp sold_date:', (err as Error).message);
    }

    // Build the signed contract PDF (attached to customer + sales rep emails)
    let contractAttachment: any = null;
    try {
      const quoteId = data?.id;
      if (quoteId && data.customer_signature) {
        const [services, materials] = await Promise.all([
          base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quoteId }),
          base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quoteId }),
        ]);
        const mergedFromIds = (data as any).merged_from_quote_ids || [];
        let sourceQuotes: any[] = [];
        if (mergedFromIds.length > 0) {
          sourceQuotes = (await Promise.all(
            mergedFromIds.map((qid: string) =>
              base44.asServiceRole.entities.Quote.filter({ id: qid }).then((r) => r[0])
            )
          )).filter(Boolean);
        }
        // Quebec / French quotes contract in the reviewed French catalog wording.
        const documentServices = await localizeQuoteServicesFr(base44, data, services).catch(() => services);
        const contractHtml = buildContractHTMLForQuote(data, documentServices, materials, sourceQuotes);
        const contractPdfBase64 = await htmlToPdfBase64(contractHtml);
        contractAttachment = {
          filename: `signed-contract-${data.quote_number || quoteId}.pdf`,
          content: contractPdfBase64,
        };
      }
    } catch (err) {
      console.error('Failed to build contract PDF:', (err as Error).message);
    }

    // Load global CC emails
    const ccEmails = await getNotificationCCEmails(base44);

    // Load notification rule for quote_sold
    const rules = await base44.asServiceRole.entities.NotificationRule.filter({ notification_key: 'quote_sold' });
    const rule = rules[0];
    // Default roles if no rule saved yet
    const enabledRoles = (rule && rule.enabled !== false)
      ? (rule.enabled_roles || ['scheduling', 'finance', 'contract_admin', 'sales_manager', 'admin'])
      : [];

    // Sales managers only see the sold-quote notification for consultants in the
    // region they manage. Determine the relevant region from the quote first,
    // then fall back to the sales rep's (consultant's) assigned region. When no
    // region can be determined, notify all sales managers so nothing is missed.
    const repEmailEarly = (data as any)?.sales_rep_email || '';
    let targetRegion: string = (data as any)?.region || '';
    if (!targetRegion && repEmailEarly) {
      const repUsers = await base44.asServiceRole.entities.User.filter({ email: repEmailEarly });
      targetRegion = repUsers[0]?.region || '';
    }

    // Each recipient group is read by its own role; the district / region tests
    // stay in JavaScript because they compare against each user's own lists.
    const [schedulingPool, financeUsers, contractAdminUsers, salesManagerPool, adminUsers] = await Promise.all([
      enabledRoles.includes('scheduling')
        ? base44.asServiceRole.entities.User.filter({ role: 'scheduling' })
        : Promise.resolve([]),
      enabledRoles.includes('finance')
        ? base44.asServiceRole.entities.User.filter({ role: 'finance' })
        : Promise.resolve([]),
      enabledRoles.includes('contract_admin')
        ? base44.asServiceRole.entities.User.filter({ role: 'contract_admin' })
        : Promise.resolve([]),
      enabledRoles.includes('sales_manager')
        ? base44.asServiceRole.entities.User.filter({ role: 'sales_manager' })
        : Promise.resolve([]),
      enabledRoles.includes('admin')
        ? base44.asServiceRole.entities.User.filter({ role: 'admin' })
        : Promise.resolve([]),
    ]);

    // Scheduling coordinators are only notified about quotes in their own districts.
    const schedulingUsers = schedulingPool.filter(u =>
      schedulingUserCoversDistrict(u, (data as any)?.district)
    );
    const salesManagerUsers = salesManagerPool.filter((u: any) => {
      if (!targetRegion) return true;
      // Match on the manager's managed_regions (the regions of consultants they oversee);
      // fall back to their single region field for managers without managed_regions set.
      const managed = Array.isArray(u.managed_regions) ? u.managed_regions : null;
      if (managed && managed.length > 0) return managed.includes(targetRegion);
      return (u.region || '') === targetRegion;
    });

    const schedulingEmails = schedulingUsers.map(u => u.email).filter(Boolean);
    const financeEmails = financeUsers.map(u => u.email).filter(Boolean);
    const contractAdminEmails = contractAdminUsers.map(u => u.email).filter(Boolean);
    const salesManagerEmails = salesManagerUsers.map(u => u.email).filter(Boolean);
    const adminEmails = adminUsers.map(u => u.email).filter(Boolean);

    const customerEmail = data.customer_email;
    const salesRepEmail = data.sales_rep_email;

    // Prepare quote summary
    const quoteNumber = data.quote_number || 'N/A';
    const customerName = data.customer_name || 'Customer';
    const renovationType = data.renovation_type || 'Renovation';
    const totalAmount = (data.total || 0).toFixed(2);
    const salesRepName = data.sales_rep_name || 'Sales Rep';
    const quoteDate = data.quote_date ? new Date(data.quote_date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : 'N/A';
    const soldDate = data.sold_date ? new Date(data.sold_date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : 'N/A';

    // 1. Email to Customer
    if (customerEmail) {
      try {
        const signedContractUrl = data.signed_contract_url || null;
        const signedContractButtonHtml = signedContractUrl
          ? `<div style="text-align: center; margin: 24px 0;">
               <a href="${signedContractUrl}" style="display:inline-block; padding:12px 28px; background:#1B2A4A; color:white; text-decoration:none; border-radius:6px; font-weight:700; font-size:14px;">
                 📄 View Your Signed Contract
               </a>
             </div>`
          : '';

        await sendResendEmail(
          [customerEmail],
          `Contract Signed – ${quoteNumber}`,
          `
            <html>
            <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
              <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
                <div style="background: #F26522; color: white; padding: 20px; border-radius: 8px 8px 0 0;">
                  <h1 style="margin: 0; font-size: 24px;">Contract Signed</h1>
                  <p style="margin: 5px 0 0 0; opacity: 0.9;">${quoteNumber}</p>
                </div>
                
                <div style="background: #f8f9fa; padding: 30px; border: 1px solid #e9ecef; border-top: none;">
                  <p>Dear ${customerName},</p>
                  
                  <p>Thank you for choosing Tri Coast Renovations! Your contract has been signed and we're ready to move forward with your project.</p>

                  ${signedContractButtonHtml}
                  
                  <div style="background: white; padding: 20px; border-radius: 6px; margin: 20px 0; border-left: 4px solid #F26522;">
                    <h2 style="margin: 0 0 15px 0; color: #1B2A4A; font-size: 18px;">Project Summary</h2>
                    <table style="width: 100%; border-collapse: collapse;">
                      <tr>
                        <td style="padding: 8px 0; color: #666;"><strong>Renovation Type:</strong></td>
                        <td style="padding: 8px 0; color: #333; text-align: right;">${renovationType}</td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 0; color: #666;"><strong>Project Total:</strong></td>
                        <td style="padding: 8px 0; color: #333; text-align: right; font-weight: bold;">$${totalAmount}</td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 0; color: #666;"><strong>Quote Date:</strong></td>
                        <td style="padding: 8px 0; color: #333; text-align: right;">${quoteDate}</td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 0; color: #666;"><strong>Sold Date:</strong></td>
                        <td style="padding: 8px 0; color: #333; text-align: right;">${soldDate}</td>
                      </tr>
                    </table>
                  </div>
                  
                  <h3 style="color: #1B2A4A; margin-top: 25px;">Next Steps</h3>
                  <ol style="line-height: 2;">
                    <li>Our operations team will review your project details</li>
                    <li>A project coordinator will contact you within 2-3 business days</li>
                    <li>We'll schedule a pre-construction meeting to finalize timelines</li>
                    <li>Material orders will be placed and trades scheduled</li>
                  </ol>
                  
                  <p style="margin-top: 25px;">Your dedicated sales representative, <strong>${salesRepName}</strong>, will remain your point of contact throughout this process.</p>
                  
                  <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e9ecef;">
                    <p style="margin: 0; color: #666; font-size: 14px;">
                      If you have any questions, please don't hesitate to reach out to us at<br/>
                      <strong>1-888-510-RENO (7366)</strong> or reply to this email.
                    </p>
                  </div>
                </div>
                
                <div style="background: #1B2A4A; color: white; padding: 15px; border-radius: 0 0 8px 8px; text-align: center; font-size: 12px;">
                  <p style="margin: 0;">Tri Coast Renovations - The Home Depot's Trusted National Renovator</p>
                </div>
              </div>
            </body>
            </html>
          `,
          contractAttachment ? [contractAttachment] : undefined
        );
      } catch (error) {
        console.error('Failed to send customer email:', error.message);
      }
    }

    // 1b. Email to Sales Rep (with signed contract PDF attached)
    if (salesRepEmail && contractAttachment) {
      try {
        const repEmailBody = `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
            <div style="background:#e8f5e9;border-left:4px solid #2e7d32;padding:16px 20px;border-radius:4px;margin-bottom:20px;">
              <p style="margin:0;font-size:18px;font-weight:bold;color:#2e7d32;">🎉 Deal Signed! Contract Approved</p>
            </div>
            <p>Hi ${salesRepName},</p>
            <p><strong>${customerName}</strong> has officially signed their contract for a <strong>${renovationType}</strong>.</p>
            <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;">
              <tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;width:40%;">Quote #</td><td style="padding:8px;border:1px solid #e0e0e0;">${quoteNumber}</td></tr>
              <tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;">Customer</td><td style="padding:8px;border:1px solid #e0e0e0;">${customerName}</td></tr>
              <tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;">Renovation Type</td><td style="padding:8px;border:1px solid #e0e0e0;">${renovationType}</td></tr>
              <tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;">Contract Total</td><td style="padding:8px;border:1px solid #e0e0e0;font-weight:bold;color:#2e7d32;">$${totalAmount}</td></tr>
              <tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;">Date Signed</td><td style="padding:8px;border:1px solid #e0e0e0;">${data.customer_signature_date || 'Today'}</td></tr>
            </table>
            <p>The signed contract is attached. Please follow up with the customer and begin scheduling next steps.</p>
            <p style="color:#666;font-size:12px;">Tri Coast Renovations · Home Depot Authorized Contractor</p>
          </div>
        `;
        await sendResendEmail(
          [salesRepEmail],
          `🎉 Contract Signed – ${customerName} – ${quoteNumber}`,
          repEmailBody,
          [contractAttachment]
        );
      } catch (error) {
        console.error('Failed to send sales rep email:', error.message);
      }
    }

    // 2. Email to Scheduling Team
    if (schedulingEmails.length > 0) {
      try {
        await sendResendEmail(
          schedulingEmails,
          `NEW SOLD PROJECT: ${quoteNumber} - ${customerName}`,
          `<html>
            <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
              <div style="max-width: 700px; margin: 0 auto; padding: 20px;">
                <div style="background: #1B2A4A; color: white; padding: 20px; border-radius: 8px 8px 0 0;">
                  <h1 style="margin: 0; font-size: 24px;">🎯 New Sold Project</h1>
                  <p style="margin: 5px 0 0 0; opacity: 0.9;">Ready for Scheduling</p>
                </div>
                <div style="background: #f8f9fa; padding: 30px; border: 1px solid #e9ecef; border-top: none;">
                  <div style="background: white; padding: 20px; border-radius: 6px; margin-bottom: 20px;">
                    <h2 style="margin: 0 0 20px 0; color: #1B2A4A; font-size: 18px;">Project Summary</h2>
                    <table style="width: 100%; border-collapse: collapse;">
                      <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Quote #:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee; font-family: monospace;">${quoteNumber}</td></tr>
                      <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Customer:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${customerName}</td></tr>
                      <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Sales Rep:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${salesRepName} (${salesRepEmail || 'N/A'})</td></tr>
                      <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Renovation Type:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${renovationType}</td></tr>
                      <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Region:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${data.region || 'N/A'}</td></tr>
                      <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Store:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${data.store_name || data.store_number || 'N/A'}</td></tr>
                      <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Sold Date:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee; font-weight: bold;">${soldDate}</td></tr>
                      <tr><td style="padding: 10px 0; color: #666;"><strong>Project Total:</strong></td><td style="padding: 10px 0; text-align: right; font-weight: bold; font-size: 20px; color: #F26522;">$${totalAmount}</td></tr>
                    </table>
                  </div>
                  ${data.notes ? `<div style="background: #fff3cd; padding: 15px; border-radius: 6px; margin-bottom: 20px; border-left: 4px solid #ffc107;"><strong style="color: #856404;">📝 Notes:</strong><p style="margin: 5px 0 0 0; white-space: pre-wrap;">${data.notes}</p></div>` : ''}
                  <div style="padding: 20px; background: #eef2ff; border-radius: 6px; border-left: 4px solid #1B2A4A;">
                    <h3 style="margin: 0 0 10px 0; color: #1B2A4A; font-size: 16px;">✓ Scheduling Action Items</h3>
                    <ul style="margin: 0; padding-left: 20px; color: #333; line-height: 2;">
                      <li>Review job details and confirm trade scope</li>
                      <li>Coordinate customer delivery date & job start date</li>
                      <li>Assign contractors and send trade scopes</li>
                      <li>Verify contractor acceptance before job start</li>
                    </ul>
                  </div>
                </div>
                <div style="background: #1B2A4A; color: white; padding: 15px; border-radius: 0 0 8px 8px; text-align: center; font-size: 12px;">
                  <p style="margin: 0;">Auto-generated notification from Tri Coast Renovations CRM</p>
                </div>
                </div>
                </body>
                </html>`
        );
      } catch (error) {
        console.error('Failed to send scheduling email:', error.message);
      }
    }

    // 3. Email to Finance Team (and contract admins)
    if (financeEmails.length > 0 || contractAdminEmails.length > 0) {
      try {
        await sendResendEmail(
          [...financeEmails, ...contractAdminEmails],
          `SOLD QUOTE FOR PROCESSING: ${quoteNumber} - ${customerName}`,
          `<html>
            <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
              <div style="max-width: 700px; margin: 0 auto; padding: 20px;">
                <div style="background: #059669; color: white; padding: 20px; border-radius: 8px 8px 0 0;">
                  <h1 style="margin: 0; font-size: 24px;">💰 Sold Quote - Finance Processing Required</h1>
                  <p style="margin: 5px 0 0 0; opacity: 0.9;">Payment Setup Needed</p>
                </div>

                <div style="background: #f8f9fa; padding: 30px; border: 1px solid #e9ecef; border-top: none;">
                  <div style="background: white; padding: 20px; border-radius: 6px; margin: 20px 0;">
                    <h2 style="margin: 0 0 20px 0; color: #1B2A4A; font-size: 20px;">Financial Summary</h2>

                    <table style="width: 100%; border-collapse: collapse;">
                      <tr>
                        <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Quote Number:</strong></td>
                        <td style="padding: 10px 0; color: #333; text-align: right; border-bottom: 1px solid #eee; font-family: monospace;">${quoteNumber}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Customer:</strong></td>
                        <td style="padding: 10px 0; color: #333; text-align: right; border-bottom: 1px solid #eee;">${customerName}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Project Total:</strong></td>
                        <td style="padding: 10px 0; color: #059669; text-align: right; border-bottom: 1px solid #eee; font-weight: bold; font-size: 18px;">$${totalAmount}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Subtotal:</strong></td>
                        <td style="padding: 10px 0; color: #333; text-align: right; border-bottom: 1px solid #eee;">$${(data.subtotal || 0).toFixed(2)}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Tax (${data.tax_rate || 13}%):</strong></td>
                        <td style="padding: 10px 0; color: #333; text-align: right; border-bottom: 1px solid #eee;">$${(data.tax_amount || 0).toFixed(2)}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Service Total:</strong></td>
                        <td style="padding: 10px 0; color: #333; text-align: right; border-bottom: 1px solid #eee;">$${(data.service_total || 0).toFixed(2)}</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Material Total:</strong></td>
                        <td style="padding: 10px 0; color: #333; text-align: right; border-bottom: 1px solid #eee;">$${(data.material_total || 0).toFixed(2)}</td>
                      </tr>
                      ${data.management_fee_enabled ? `
                      <tr>
                        <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Management Fee:</strong></td>
                        <td style="padding: 10px 0; color: #333; text-align: right; border-bottom: 1px solid #eee;">$${(data.management_fee || 0).toFixed(2)}</td>
                      </tr>
                      ` : ''}
                      <tr>
                        <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Commission:</strong></td>
                        <td style="padding: 10px 0; color: #333; text-align: right; border-bottom: 1px solid #eee;">${data.commission_slab || 'N/A'} ($${(data.commission_amount || 0).toFixed(2)})</td>
                      </tr>
                      <tr>
                        <td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Sold Date:</strong></td>
                        <td style="padding: 10px 0; color: #333; text-align: right; border-bottom: 1px solid #eee; font-weight: bold;">${soldDate}</td>
                      </tr>
                    </table>
                  </div>

                  <div style="margin-top: 25px; padding: 20px; background: #f0fdf4; border-radius: 6px; border-left: 4px solid #059669;">
                    <h3 style="margin: 0 0 10px 0; color: #059669; font-size: 16px;">✓ Finance Action Items</h3>
                    <ul style="margin: 0; padding-left: 20px; color: #333; line-height: 2;">
                      <li>Set up payment schedule in system</li>
                      <li>Prepare payment milestone notifications</li>
                      <li>Coordinate with sales rep on deposit collection</li>
                      <li>Update commission tracking</li>
                    </ul>
                  </div>

                  ${data.notes ? `
                  <div style="background: #fff3cd; padding: 15px; border-radius: 6px; margin: 20px 0; border-left: 4px solid #ffc107;">
                    <h3 style="margin: 0 0 10px 0; color: #856404; font-size: 16px;">📝 Additional Notes</h3>
                    <p style="margin: 0; white-space: pre-wrap;">${data.notes}</p>
                  </div>
                  ` : ''}
                </div>

                <div style="background: #1B2A4A; color: white; padding: 15px; border-radius: 0 0 8px 8px; text-align: center; font-size: 12px;">
                  <p style="margin: 0;">Auto-generated notification from Tri Coast Renovations CRM</p>
                </div>
              </div>
            </body>
            </html>`
        );
      } catch (error) {
        console.error('Failed to send finance email:', error.message);
      }
    }

    // 4. Email to Sales Managers
    if (salesManagerEmails.length > 0) {
      try {
        await sendResendEmail(
          salesManagerEmails,
          `🏆 Quote Sold: ${quoteNumber} — ${customerName} ($${totalAmount})`,
          `<html>
            <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
              <div style="max-width: 700px; margin: 0 auto; padding: 20px;">
                <div style="background: #F26522; color: white; padding: 20px; border-radius: 8px 8px 0 0;">
                  <h1 style="margin: 0; font-size: 24px;">🏆 New Sale Closed!</h1>
                  <p style="margin: 5px 0 0 0; opacity: 0.9;">Quote ${quoteNumber} has been sold</p>
                </div>
                <div style="background: #f8f9fa; padding: 30px; border: 1px solid #e9ecef; border-top: none;">
                  <div style="background: white; padding: 20px; border-radius: 6px; margin-bottom: 20px;">
                    <h2 style="margin: 0 0 20px 0; color: #1B2A4A; font-size: 18px;">Sale Summary</h2>
                    <table style="width: 100%; border-collapse: collapse;">
                      <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Quote #:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee; font-family: monospace;">${quoteNumber}</td></tr>
                      <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Customer:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${customerName}</td></tr>
                      <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Sales Rep:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${salesRepName} (${salesRepEmail || 'N/A'})</td></tr>
                      <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Renovation Type:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${renovationType}</td></tr>
                      <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Region:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${data.region || 'N/A'}</td></tr>
                      <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Store:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${data.store_name || data.store_number || 'N/A'}</td></tr>
                      <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Commission:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${data.commission_slab || 'N/A'} ($${(data.commission_amount || 0).toFixed(2)})</td></tr>
                      <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Sold Date:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee; font-weight: bold;">${soldDate}</td></tr>
                      <tr><td style="padding: 10px 0; color: #666;"><strong>Project Total:</strong></td><td style="padding: 10px 0; text-align: right; font-weight: bold; font-size: 20px; color: #F26522;">$${totalAmount}</td></tr>
                    </table>
                  </div>
                  ${data.notes ? `<div style="background: #fff3cd; padding: 15px; border-radius: 6px; border-left: 4px solid #ffc107;"><strong style="color: #856404;">📝 Notes:</strong><p style="margin: 5px 0 0 0; white-space: pre-wrap;">${data.notes}</p></div>` : ''}
                </div>
                <div style="background: #1B2A4A; color: white; padding: 15px; border-radius: 0 0 8px 8px; text-align: center; font-size: 12px;">
                  <p style="margin: 0;">Auto-generated notification from Tri Coast Renovations CRM</p>
                </div>
                </div>
                </body>
                </html>`
        );
      } catch (error) {
        console.error('Failed to send sales manager email:', error.message);
      }
    }

    // 5. CC emails — send a brief summary to all global CC recipients
    if (ccEmails.length > 0) {
      try {
        await sendResendEmail(
          ccEmails,
          `[CC] Quote Sold: ${quoteNumber} — ${customerName} ($${totalAmount})`,
          `<html><body style="font-family: Arial, sans-serif; color: #333; padding: 20px;">
            <h2 style="color: #F26522;">Quote Sold Notification (CC)</h2>
            <p><strong>Quote:</strong> ${quoteNumber}</p>
            <p><strong>Customer:</strong> ${customerName}</p>
            <p><strong>Sales Rep:</strong> ${salesRepName}</p>
            <p><strong>Renovation:</strong> ${renovationType}</p>
            <p><strong>Total:</strong> $${totalAmount}</p>
            <p><strong>Region:</strong> ${data.region || 'N/A'}</p>
            <p><strong>Sold Date:</strong> ${soldDate}</p>
            <p style="color:#888; font-size:12px;">This is a CC copy of an automated Tri Coast notification.</p>
          </body></html>`
        );
      } catch (error) {
        console.error('Failed to send CC emails:', error.message);
      }
    }

    // 6. Email to Admins (via Resend for reliability)
    if (adminEmails.length > 0) {
      try {
        await sendResendEmail(
          adminEmails,
          `🏆 Quote Sold: ${quoteNumber} — ${customerName} ($${totalAmount})`,
          `<html><body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
            <div style="max-width: 700px; margin: 0 auto; padding: 20px;">
              <div style="background: #F26522; color: white; padding: 20px; border-radius: 8px 8px 0 0;">
                <h1 style="margin: 0; font-size: 24px;">🏆 New Sale Closed!</h1>
                <p style="margin: 5px 0 0 0; opacity: 0.9;">Quote ${quoteNumber} has been sold</p>
              </div>
              <div style="background: #f8f9fa; padding: 30px; border: 1px solid #e9ecef; border-top: none;">
                <div style="background: white; padding: 20px; border-radius: 6px; margin-bottom: 20px;">
                  <h2 style="margin: 0 0 20px 0; color: #1B2A4A; font-size: 18px;">Sale Summary</h2>
                  <table style="width: 100%; border-collapse: collapse;">
                    <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Quote #:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee; font-family: monospace;">${quoteNumber}</td></tr>
                    <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Customer:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${customerName}</td></tr>
                    <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Sales Rep:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${salesRepName} (${salesRepEmail || 'N/A'})</td></tr>
                    <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Renovation Type:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${renovationType}</td></tr>
                    <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Region:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${data.region || 'N/A'}</td></tr>
                    <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Store:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${data.store_name || data.store_number || 'N/A'}</td></tr>
                    <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Commission:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee;">${data.commission_slab || 'N/A'} ($${(data.commission_amount || 0).toFixed(2)})</td></tr>
                    <tr><td style="padding: 10px 0; color: #666; border-bottom: 1px solid #eee;"><strong>Sold Date:</strong></td><td style="padding: 10px 0; text-align: right; border-bottom: 1px solid #eee; font-weight: bold;">${soldDate}</td></tr>
                    <tr><td style="padding: 10px 0; color: #666;"><strong>Project Total:</strong></td><td style="padding: 10px 0; text-align: right; font-weight: bold; font-size: 20px; color: #F26522;">$${totalAmount}</td></tr>
                  </table>
                </div>
                ${data.notes ? `<div style="background: #fff3cd; padding: 15px; border-radius: 6px; border-left: 4px solid #ffc107;"><strong style="color: #856404;">📝 Notes:</strong><p style="margin: 5px 0 0 0; white-space: pre-wrap;">${data.notes}</p></div>` : ''}
              </div>
              <div style="background: #1B2A4A; color: white; padding: 15px; border-radius: 0 0 8px 8px; text-align: center; font-size: 12px;">
                <p style="margin: 0;">Auto-generated notification from Tri Coast Renovations CRM</p>
              </div>
            </div>
          </body></html>`
        );
      } catch (error) {
        console.error('Failed to send admin email:', error.message);
      }
    }

    return Response.json({ 
      success: true, 
      emails_sent: {
        customer: !!customerEmail,
        scheduling: schedulingEmails.length > 0,
        finance: financeEmails.length > 0,
        sales_manager: salesManagerEmails.length > 0,
        admin: adminEmails.length > 0,
      }
    });
  } catch (error) {
    console.error('Error in notifyQuoteSold:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});