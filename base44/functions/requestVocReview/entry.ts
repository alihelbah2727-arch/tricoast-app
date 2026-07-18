import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { quote_id } = await req.json();
    if (!quote_id) return Response.json({ error: 'quote_id is required' }, { status: 400 });

    const quote = await base44.asServiceRole.entities.Quote.get(quote_id);
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    if (!quote.project_manager_email) {
      return Response.json({ error: 'No project manager assigned to this quote' }, { status: 400 });
    }

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    if (!RESEND_API_KEY) return Response.json({ error: 'RESEND_API_KEY not configured' }, { status: 500 });

    // Use the request's origin to build absolute URLs so they work in both preview and production
    const origin = req.headers.get('origin') || req.headers.get('referer')?.replace(/\/[^/]*$/, '') || 'https://tricosthome.base44.app';
    const approveUrl = `${origin}/voc-response/${quote_id}?response=approved`;
    const declineUrl = `${origin}/voc-response/${quote_id}?response=declined`;

    const emailBody = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: #1e3a5f; padding: 20px; border-radius: 8px 8px 0 0;">
          <h1 style="color: white; margin: 0; font-size: 20px;">VOC Review Request</h1>
          <p style="color: #93c5fd; margin: 5px 0 0 0; font-size: 14px;">Tri Coast Renovations</p>
        </div>
        <div style="background: #f8fafc; padding: 24px; border: 1px solid #e2e8f0; border-top: none;">
          <p style="color: #374151; font-size: 15px;">Hi ${quote.project_manager_name || 'Project Manager'},</p>
          <p style="color: #374151; font-size: 15px;">
            The renovation project for <strong>${quote.customer_name}</strong> (Quote #${quote.quote_number || quote_id.slice(-6)}) 
            is nearing completion. We'd like to send the customer a Voice of Customer (VOC) satisfaction survey.
          </p>
          <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">
            <p style="margin: 0 0 8px 0; font-weight: bold; color: #1e3a5f;">Project Details</p>
            <p style="margin: 4px 0; color: #6b7280; font-size: 14px;">Customer: <strong style="color: #374151;">${quote.customer_name}</strong></p>
            <p style="margin: 4px 0; color: #6b7280; font-size: 14px;">Renovation: <strong style="color: #374151;">${quote.renovation_type || '—'}</strong></p>
            <p style="margin: 4px 0; color: #6b7280; font-size: 14px;">Address: <strong style="color: #374151;">${quote.customer_address || '—'}</strong></p>
          </div>
          <p style="color: #374151; font-size: 15px; font-weight: bold;">Is it appropriate to send the customer a VOC survey?</p>
          <div style="text-align: center; margin: 24px 0; display: flex; gap: 12px; justify-content: center;">
            <a href="${approveUrl}" 
               style="display: inline-block; background: #16a34a; color: white; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-size: 16px; font-weight: bold;">
              ✓ Yes, Send VOC Survey
            </a>
            <a href="${declineUrl}" 
               style="display: inline-block; background: #dc2626; color: white; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-size: 16px; font-weight: bold;">
              ✗ No, Not Ready
            </a>
          </div>
          <p style="color: #9ca3af; font-size: 12px; text-align: center;">
            Clicking "Yes" will automatically send a satisfaction survey to ${quote.customer_email || 'the customer'}.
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
        from: 'Tri Coast Renovations <no-reply@tricosthome.com>',
        to: [quote.project_manager_email],
        subject: `VOC Review Request – ${quote.customer_name}`,
        html: emailBody,
        reply_to: user.email,
      }),
    });

    if (!resendRes.ok) {
      const errText = await resendRes.text();
      console.error('Resend error:', errText);
      return Response.json({ error: 'Failed to send email', details: errText }, { status: 500 });
    }

    // Update quote to track the request
    await base44.asServiceRole.entities.Quote.update(quote_id, {
      voc_review_status: 'requested',
      voc_review_requested_at: new Date().toISOString(),
    });

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'general',
      quote_id,
      quote_number: quote.quote_number,
      customer_name: quote.customer_name,
      recipient_email: quote.project_manager_email,
      recipients: quote.project_manager_email,
      subject: `VOC Review Request – ${quote.customer_name}`,
      sent_by_email: user.email,
      status: 'success',
      details: 'VOC review request sent to project manager',
    });

    return Response.json({ success: true });
  } catch (error) {
    console.error('requestVocReview error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});