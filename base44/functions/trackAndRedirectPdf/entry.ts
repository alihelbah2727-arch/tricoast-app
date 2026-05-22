import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const url = new URL(req.url);
    const quote_id = url.searchParams.get('quote_id');
    const customer_email = url.searchParams.get('customer_email');
    const quote_number = url.searchParams.get('quote_number') || '';
    const pdf_url = url.searchParams.get('pdf_url');

    if (!quote_id || !pdf_url) {
      return new Response('Missing required parameters', { status: 400 });
    }

    const base44 = createClientFromRequest(req);

    // Record the PDF view
    await base44.asServiceRole.entities.QuoteView.create({
      quote_id,
      quote_number,
      viewer_email: customer_email || 'unknown',
      viewer_name: customer_email || 'Customer',
      session_id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      view_start: new Date().toISOString(),
      // PDF views are single-point events — mark end immediately with 0 duration
      view_end: new Date().toISOString(),
      duration_seconds: 0,
    });

    // Redirect to the actual PDF
    return Response.redirect(pdf_url, 302);
  } catch (error) {
    // Even on error, try to redirect if we have a pdf_url
    const url = new URL(req.url);
    const pdf_url = url.searchParams.get('pdf_url');
    if (pdf_url) {
      return Response.redirect(pdf_url, 302);
    }
    return new Response('Error: ' + error.message, { status: 500 });
  }
});