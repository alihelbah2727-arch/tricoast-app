import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { normalizeEmailList } from '../../shared/normalizeEmail.ts';
import { schedulingUserCoversDistrict } from '../../shared/districtRecipients.ts';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const { event, data } = await req.json();

        if (!data || !data.quote_id) {
            return Response.json({ error: 'Missing quote_id in payload' }, { status: 400 });
        }

        // Fetch quote and report data
        const quote = await base44.entities.Quote.get(data.quote_id);
        const report = await base44.entities.QuoteReport.get(data.id);

        if (!quote || !report) {
            return Response.json({ error: 'Quote or Report not found' }, { status: 404 });
        }

        // Get recipients: Customer, Scheduling role users, and Payment Notification Recipients from settings
        const allUsers = await base44.entities.User.list();
        // Only scheduling users who cover this quote's district are notified.
        const schedulingUsers = allUsers
            .filter(u => u.role === 'scheduling' && schedulingUserCoversDistrict(u, quote.district))
            .map(u => u.email).filter(Boolean);

        // Determine coordinator based on the quote's district, matched against each
        // scheduling user's assigned_districts. When the quote's district field is empty,
        // fall back to the district stored on the StoreCatalog record for this store.
        let quoteDistrict = (quote.district || '').trim();
        if (!quoteDistrict && quote.store_number) {
            const storeRec = await base44.entities.StoreCatalog.filter({ store_number: quote.store_number });
            quoteDistrict = (storeRec[0]?.district || '').trim();
        }
        const coordinators = allUsers.filter(u => u.role === 'scheduling');
        const norm = (v) => String(v || '').trim().toLowerCase();
        const coordinator =
            coordinators.find(u => (u.assigned_districts || []).some(d => norm(d) === norm(quoteDistrict))) ||
            coordinators[0];

        // Clean first name (handles "olivia", "lori.iannizzi", etc.)
        const rawFirst = (coordinator?.full_name || 'Lori').split(/[.\s]/)[0];
        const coordinatorName = rawFirst.charAt(0).toUpperCase() + rawFirst.slice(1).toLowerCase();
        const coordinatorPhone = coordinator?.phone || '888-510-7366 Ext. 204';

        // Lori's template confirms the deposit was submitted; Olivia's template states it is due.
        const depositLine = coordinatorName.toLowerCase() === 'olivia'
            ? 'Your initial 40% deposit is due at The Home Depot.'
            : 'Your initial 40% deposit has been successfully submitted to The Home Depot.';

        // Get payment notification recipients from settings
        const notificationSettings = await base44.entities.AppSettings.filter({ key: 'payment_notification_emails' });
        let notificationEmails = [];
        if (notificationSettings.length > 0) {
            try {
                notificationEmails = JSON.parse(notificationSettings[0].value);
            } catch (e) {
                console.error('Failed to parse payment notification emails:', e);
            }
        }

        // Combine all recipients (excluding customer email which is added separately)
        const internalRecipients = [...new Set([...schedulingUsers, ...notificationEmails])].filter(Boolean);

        if (internalRecipients.length === 0 && !quote.customer_email) {
            return Response.json({ error: 'No recipients found to notify' }, { status: 400 });
        }

        // Prepare email content
        const subject = `1st Payment Verified - ${quote.quote_number} - ${quote.customer_name}`;
        
        // Generate PDF using DocRaptor
        const DOCRAPTOR_API_KEY = Deno.env.get('DOCRAPTOR_API_KEY');
        if (!DOCRAPTOR_API_KEY) {
            return Response.json({ error: 'DOCRAPTOR_API_KEY not configured' }, { status: 500 });
        }

        const logoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/1ee799ab9_image.png';
        const pdfHtml = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Payment Verification Letter</title>
  <style>
    body { font-family: Arial, sans-serif; font-size: 11pt; color: #333; line-height: 1.6; }
    .header { text-align: center; margin-bottom: 30px; }
    .header img { height: 50px; }
    .content { margin-bottom: 30px; }
    .highlight { background: #f0f0f0; padding: 15px; border-left: 4px solid #F26522; margin: 20px 0; }
    .footer { margin-top: 40px; font-size: 10pt; color: #666; }
    .signature { margin-top: 30px; }
    table { width: 100%; border-collapse: collapse; margin: 20px 0; }
    td { padding: 8px 0; }
    .label { font-weight: bold; width: 35%; }
  </style>
</head>
<body>
  <div class="header">
    <img src="${logoUrl}" alt="TriCoast Renovations" />
  </div>
  
  <div class="content">
    <p>Dear ${quote.customer_name},</p>
    
    <p>Thank you for choosing TriCoast Renovations for your project. We're excited to partner with you and help bring your renovation vision to life.</p>
    
    <p>${depositLine}</p>
    
    <p>The TriCoast Renovations team will be confirming and scheduling your project start date. Projects begin within 6-8 weeks from the time we have a finalized finish materials list and we'll keep you updated as we finalize the schedule.</p>
    
    <p>If you're still working with your sales representative to finalize your finish material selections, completing this step as soon as possible is imperative to avoid any delays.</p>
    
    <p>Attached is a letter with helpful information and FAQs about your Home Depot renovation. If you have any questions along the way, we're here to help—please feel free to reach out to your project coordinator ${coordinatorName} who is copied on this email by email or at the phone number below.</p>
    
    <p style="margin-top: 24px;">Thank you for the opportunity to help bring your renovation vision to life. As The Home Depot's trusted National Home Renovator, you can feel confident that we'll deliver an experience and result that exceeds your expectations.</p>
    
    <table>
      <tr><td class="label">Quote Number:</td><td>${quote.quote_number || 'N/A'}</td></tr>
      <tr><td class="label">Customer:</td><td>${quote.customer_name}</td></tr>
      <tr><td class="label">Payment Amount:</td><td>$${(report.payment_1_amount || 0).toFixed(2)}</td></tr>
      <tr><td class="label">Verification Date:</td><td>${new Date().toLocaleDateString('en-CA')}</td></tr>
    </table>
    
    <div class="signature">
      <p style="margin-top: 30px;">
        <strong>TriCoast Renovations Inc.</strong><br/>
        4 Abacus Road, Unit #10<br/>
        Brampton, ON<br/>
        L6T 5J6<br/>
        Office: ${coordinatorPhone}<br/>
        Web: www.tricoastrenos.com
      </p>
    </div>
  </div>
  
  <div class="footer">
    <p>This is an automated payment verification notice from Tri Coast Renovations.</p>
  </div>
</body>
</html>`;

        const docraptorRes = await fetch('https://docraptor.com/docs', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Basic ${btoa(DOCRAPTOR_API_KEY + ':')}`,
            },
            body: JSON.stringify({
                doc: {
                    document_content: pdfHtml,
                    name: `Payment_Verification_${quote.quote_number || quote.id}.pdf`,
                    document_type: 'pdf',
                    test: false,
                    prince_options: {
                        baseurl: 'https://renovations.tricoast.ca',
                    },
                },
            }),
        });

        if (!docraptorRes.ok) {
            const errorData = await docraptorRes.json();
            console.error('DocRaptor PDF generation failed:', errorData);
            throw new Error('Failed to generate PDF');
        }

        const pdfBlob = await docraptorRes.blob();
        const pdfArrayBuffer = await pdfBlob.arrayBuffer();
        const pdfBase64 = btoa(String.fromCharCode(...new Uint8Array(pdfArrayBuffer)));

        // Fetch the Customer Start Guide PDF to attach alongside the verification letter.
        // Encoded in chunks to avoid the call-stack limit of String.fromCharCode(...spread)
        // which silently drops attachments larger than ~100KB.
        const startGuideUrl = 'https://media.base44.com/files/public/69ebcaa8425be0da00726f40/aecc24ddc_TriCoastCustomerStartGuide.pdf';
        let startGuideBase64 = '';
        try {
            const sgRes = await fetch(startGuideUrl);
            if (sgRes.ok) {
                const sgBuffer = await sgRes.arrayBuffer();
                const bytes = new Uint8Array(sgBuffer);
                let binary = '';
                const chunkSize = 0x8000;
                for (let i = 0; i < bytes.length; i += chunkSize) {
                    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
                }
                startGuideBase64 = btoa(binary);
            } else {
                console.error('Customer start guide fetch returned non-OK status:', sgRes.status);
            }
        } catch (e) {
            console.error('Failed to fetch customer start guide PDF:', e);
        }

        // Send email via Resend with PDF attachment
        const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
        if (!RESEND_API_KEY) {
            return Response.json({ error: 'RESEND_API_KEY not configured' }, { status: 500 });
        }

        // Build recipient list: customer + internal recipients
        // Test mode: if test_email is provided, send only to that address
        const allRecipients = data.test_email
            ? [data.test_email]
            : [quote.customer_email, ...internalRecipients].filter(Boolean);

        const emailRes = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${RESEND_API_KEY}`,
            },
            body: JSON.stringify({
                from: 'TriCoast Renovations <noreply@tricoast-os.com>',
                to: normalizeEmailList(allRecipients),
                subject: subject,
                reply_to: buildReplyTo('quote', quote.id, quote.sales_rep_email) || quote.sales_rep_email,
                html: `<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
                    <p style="margin-bottom: 16px;">Thank you for choosing TriCoast Renovations for your project. We're excited to partner with you and help bring your renovation vision to life.</p>
                    <p style="margin-bottom: 16px;">${depositLine}</p>
                    <p style="margin-bottom: 16px;">The TriCoast Renovations team will be confirming and scheduling your project start date. Projects begin within 6-8 weeks from the time we have a finalized finish materials list and we'll keep you updated as we finalize the schedule.</p>
                    <p style="margin-bottom: 16px;">If you're still working with your sales representative to finalize your finish material selections, completing this step as soon as possible is imperative to avoid any delays.</p>
                    <p style="margin-bottom: 16px;">Attached is a letter with helpful information and FAQs about your Home Depot renovation. If you have any questions along the way, we're here to help—please feel free to reach out to your project coordinator ${coordinatorName} who is copied on this email by email or at the phone number below.</p>
                    <p style="margin-bottom: 16px; margin-top: 24px;">Thank you for the opportunity to help bring your renovation vision to life. As The Home Depot's trusted National Home Renovator, you can feel confident that we'll deliver an experience and result that exceeds your expectations.</p>
                    <p style="margin-top: 30px;">
                        <strong>TriCoast Renovations Inc.</strong><br/>
                        4 Abacus Road, Unit #10<br/>
                        Brampton, ON<br/>
                        L6T 5J6<br/>
                        Office: ${coordinatorPhone}<br/>
                        Web: www.tricoastrenos.com
                    </p>
                </div>`,
                attachments: [
                    {
                        filename: `Payment_Verification_${quote.quote_number || quote.id}.pdf`,
                        content: pdfBase64,
                    },
                    ...(startGuideBase64 ? [{
                        filename: 'TriCoast_Customer_Start_Guide.pdf',
                        content: startGuideBase64,
                    }] : []),
                ],
            }),
        });

        if (!emailRes.ok) {
            const errorData = await emailRes.json();
            console.error('Email send failed:', errorData);
            return Response.json({ error: 'Failed to send email', details: errorData }, { status: 500 });
        }

        const emailResult = await emailRes.json();
        console.log('Payment verification email sent:', emailResult.id);

        // Update the quote report to mark email as sent
        if (data.id) {
            await base44.entities.QuoteReport.update(data.id, {
                payment_1_email_sent: true,
                payment_1_email_sent_at: new Date().toISOString()
            });
        }

        // Log the email in EmailLogs entity
        await base44.entities.EmailLog.create({
            type: 'payment_verification',
            recipient_email: quote.customer_email,
            subject: subject,
            quote_id: quote.id,
            quote_number: quote.quote_number,
            customer_name: quote.customer_name,
            status: 'success',
            details: `Payment verification email sent to ${quote.customer_email} with coordinator ${coordinatorName}. Email ID: ${emailResult.id}`
        });

        return Response.json({ 
            success: true, 
            message: 'Payment verification email with PDF sent successfully',
            email_id: emailResult.id 
        });
    } catch (error) {
        console.error('Error in sendPaymentVerificationEmail:', error);
        return Response.json({ error: error.message }, { status: 500 });
    }
});