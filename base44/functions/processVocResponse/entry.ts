import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    // This is a public endpoint (PM clicks from email link), use service role
    const { quote_id, response } = await req.json();

    if (!quote_id || !response) {
      return Response.json({ error: 'quote_id and response are required' }, { status: 400 });
    }
    if (!['approved', 'declined'].includes(response)) {
      return Response.json({ error: 'response must be "approved" or "declined"' }, { status: 400 });
    }

    const quote = await base44.asServiceRole.entities.Quote.get(quote_id);
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    // Idempotency: if already approved or declined, return special signal
    if (quote.voc_review_status === 'approved' || quote.voc_review_status === 'declined') {
      return Response.json({ error: 'already_responded' }, { status: 200 });
    }

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    if (!RESEND_API_KEY) return Response.json({ error: 'RESEND_API_KEY not configured' }, { status: 500 });

    // Update PM response on the quote
    await base44.asServiceRole.entities.Quote.update(quote_id, {
      voc_review_status: response,
      voc_review_responded_at: new Date().toISOString(),
    });

    if (response === 'approved') {
      if (!quote.customer_email) {
        return Response.json({ error: 'Customer email not available on this quote' }, { status: 400 });
      }

      const customerEmailBody = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: #1e3a5f; padding: 20px; border-radius: 8px 8px 0 0;">
            <h1 style="color: white; margin: 0; font-size: 20px;">How Did We Do?</h1>
            <p style="color: #93c5fd; margin: 5px 0 0 0; font-size: 14px;">Tri Coast Renovations – Customer Satisfaction Survey</p>
          </div>
          <div style="background: #f8fafc; padding: 24px; border: 1px solid #e2e8f0; border-top: none;">
            <p style="color: #374151; font-size: 15px;">Hi ${quote.customer_name},</p>
            <p style="color: #374151; font-size: 15px;">
              Thank you for choosing Tri Coast Renovations for your recent 
              <strong>${quote.renovation_type || 'renovation'}</strong> project${quote.customer_address ? ` at ${quote.customer_address}` : ''}.
            </p>
            <p style="color: #374151; font-size: 15px;">
              We value your feedback and would love to know how your experience was. 
              Your input helps us continue to improve our service quality.
            </p>
            <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 20px; margin: 20px 0; text-align: center;">
              <p style="color: #1e3a5f; font-size: 16px; font-weight: bold; margin-bottom: 16px;">How would you rate your overall experience?</p>
              <div style="display: flex; justify-content: center; gap: 8px; flex-wrap: wrap;">
                ${[1,2,3,4,5].map(n => `
                  <span style="display: inline-block; width: 40px; height: 40px; line-height: 40px; 
                               background: #f59e0b; color: white; border-radius: 50%; font-size: 18px; 
                               font-weight: bold; text-align: center;">${n}</span>
                `).join('')}
              </div>
              <p style="color: #6b7280; font-size: 13px; margin-top: 8px;">1 = Poor &nbsp;&nbsp; 5 = Excellent</p>
            </div>
            <p style="color: #374151; font-size: 15px;">
              Please reply to this email with your rating and any comments you'd like to share. 
              We'd especially love to hear:
            </p>
            <ul style="color: #374151; font-size: 14px; line-height: 1.8;">
              <li>Quality of workmanship</li>
              <li>Professionalism of the team</li>
              <li>Communication throughout the project</li>
              <li>Would you recommend us to friends or family?</li>
            </ul>
            <p style="color: #374151; font-size: 15px;">
              Your feedback means a lot to us and helps us serve future customers better.
            </p>
            <p style="color: #374151; font-size: 15px;">
              Thank you again for trusting us with your home,<br/>
              <strong>The Tri Coast Renovations Team</strong>
            </p>
          </div>
        </div>
      `;

      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'Tri Coast Renovations <noreply@tricoast-os.com>',
          to: [quote.customer_email],
          cc: (quote.project_manager_email ? [quote.project_manager_email] : []),
          subject: `How did we do? – Your Tri Coast Renovation`,
          html: customerEmailBody,
          reply_to: quote.project_manager_email || quote.sales_rep_email,
        }),
      });

      if (!resendRes.ok) {
        const errText = await resendRes.text();
        console.error('Resend customer email error:', errText);
        return Response.json({ error: 'Failed to send customer VOC email', details: errText }, { status: 500 });
      }

      // Mark customer email as sent
      await base44.asServiceRole.entities.Quote.update(quote_id, {
        voc_customer_email_sent: true,
        voc_customer_email_sent_at: new Date().toISOString(),
      });

      await base44.asServiceRole.entities.EmailLog.create({
        type: 'general',
        quote_id,
        quote_number: quote.quote_number,
        customer_name: quote.customer_name,
        recipient_email: quote.customer_email,
        recipients: quote.customer_email,
        subject: `How did we do? – Your Tri Coast Renovation`,
        sent_by_email: 'system',
        status: 'success',
        details: 'VOC customer satisfaction survey sent',
      });
    }

    return Response.json({
      success: true,
      response,
      customer_email_sent: response === 'approved',
    });
  } catch (error) {
    console.error('processVocResponse error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});