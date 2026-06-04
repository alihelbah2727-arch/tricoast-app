import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import Stripe from 'npm:stripe@17.0.0';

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
        const schedulingUsers = allUsers.filter(u => u.role === 'scheduling').map(u => u.email).filter(Boolean);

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
        
        // Send email via Resend
        const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
        if (!RESEND_API_KEY) {
            return Response.json({ error: 'RESEND_API_KEY not configured' }, { status: 500 });
        }

        // Build recipient list: customer + internal recipients
        const allRecipients = [quote.customer_email, ...internalRecipients].filter(Boolean);

        const emailRes = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${RESEND_API_KEY}`,
            },
            body: JSON.stringify({
                from: 'TriCoast Renovations <noreply@renovations.tricoast.ca>',
                to: allRecipients,
                subject: subject,
                html: `<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
                    <p style="margin-bottom: 16px;">Thank you for choosing TriCoast Renovations for your project. We're excited to partner with you and help bring your renovation vision to life.</p>
                    <p style="margin-bottom: 16px;">Your initial 40% deposit has been successfully submitted to The Home Depot. The TriCoast Renovations team will be confirming and scheduling your project start date. Projects begin within 6-8 weeks from the time we have a finalized finish materials list and we'll keep you updated as we finalize the schedule.</p>
                    <p style="margin-bottom: 16px;">If you're still working with your sales representative to finalize your finish material selections, completing this step as soon as possible is imperative to avoid any delays.</p>
                    <p style="margin-bottom: 16px;">Attached is a letter with helpful information and FAQs about your Home Depot renovation. If you have any questions along the way, we're here to help—please feel free to reach out to your project coordinator Lori who is copied on this email by email or at the phone number below.</p>
                    <p style="margin-bottom: 16px;">Thank you for the opportunity to help bring your renovation vision to life. As The Home Depot's trusted National Home Renovator, you can feel confident that we'll deliver an experience and result that exceeds your expectations.</p>
                    <p style="margin-bottom: 16px; margin-top: 24px;"><strong>${quote.sales_rep_name || 'Tri Coast Renovations'}</strong><br/>Tri Coast Renovations</p>
                </div>`,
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

        return Response.json({ 
            success: true, 
            message: 'Payment verification email sent successfully',
            email_id: emailResult.id 
        });
    } catch (error) {
        console.error('Error in sendPaymentVerificationEmail:', error);
        return Response.json({ error: error.message }, { status: 500 });
    }
});