import { createClient } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const quote_id = url.searchParams.get('quote_id');
  const customer_email = url.searchParams.get('customer_email');
  const quote_number = url.searchParams.get('quote_number') || '';
  const pdf_url = url.searchParams.get('pdf_url');

  // Always redirect to PDF if available, even on error
  const redirectToPdf = () => pdf_url
    ? Response.redirect(pdf_url, 302)
    : new Response('Missing pdf_url', { status: 400 });

  if (!quote_id || !pdf_url) {
    return redirectToPdf();
  }

  try {
    const base44 = createClient({
      appId: Deno.env.get('BASE44_APP_ID'),
      serviceRoleKey: true,
    });

    await base44.asServiceRole.entities.QuoteView.create({
      quote_id,
      quote_number,
      viewer_email: customer_email || 'unknown',
      viewer_name: customer_email || 'Customer',
      session_id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      view_start: new Date().toISOString(),
      view_end: new Date().toISOString(),
      duration_seconds: 0,
    });
  } catch (_err) {
    // Silently fail tracking — still redirect customer to PDF
  }

  return Response.redirect(pdf_url, 302);
});