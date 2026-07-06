import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const { quote_id, author_name, author_email, message } = await req.json();

    if (!quote_id || !author_name || !author_email || !message) {
      return Response.json({ error: 'quote_id, author_name, author_email, and message are required' }, { status: 400 });
    }

    const base44 = createClientFromRequest(req);

    // Verify the quote exists
    const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quote_id });
    if (!quotes[0]) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    const quote = quotes[0];

    // Save the comment
    const comment = await base44.asServiceRole.entities.QuoteComment.create({
      quote_id,
      author_name,
      author_email,
      author_role: 'customer',
      message,
    });

    // Notify the sales rep by email
    if (quote.sales_rep_email) {
      await base44.asServiceRole.integrations.Core.SendEmail({
        to: quote.sales_rep_email,
        subject: `New comment on Quote ${quote.quote_number} from ${author_name}`,
        body: `<div style="font-family:Arial,sans-serif;font-size:14px;color:#333;">
          <p>Hi ${quote.sales_rep_name || 'there'},</p>
          <p><strong>${author_name}</strong> (${author_email}) left a comment on quote <strong>${quote.quote_number}</strong>:</p>
          <blockquote style="border-left:3px solid #F26522;padding:10px 16px;background:#f9f9f9;margin:16px 0;font-style:italic;">${message}</blockquote>
          <p>Log in to the app to respond.</p>
        </div>`,
      });
    }

    return Response.json({ success: true, comment });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});