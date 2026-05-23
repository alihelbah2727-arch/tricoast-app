import { createClient } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const quote_id = url.searchParams.get('quote_id');
  const customer_email = url.searchParams.get('customer_email');
  const quote_number = url.searchParams.get('quote_number') || '';
  // pdf_url may be passed directly (legacy) or looked up from the quote record
  let pdf_url = url.searchParams.get('pdf_url');

  if (!quote_id) {
    return pdf_url
      ? Response.redirect(pdf_url, 302)
      : new Response('Missing quote_id', { status: 400 });
  }

  try {
    const base44 = createClient({
      appId: Deno.env.get('BASE44_APP_ID'),
      serviceRoleKey: true,
    });

    // If no pdf_url passed, generate a fresh one from DocRaptor
    if (!pdf_url) {
      const pdfRes = await base44.asServiceRole.functions.invoke('getQuotePdfUrl', { quote_id });
      pdf_url = pdfRes?.file_url;
    }

    if (!pdf_url) {
      return new Response('Could not generate PDF', { status: 500 });
    }

    // Track the view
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
    // Silently fail — still try to redirect
    if (!pdf_url) return new Response('Error generating PDF', { status: 500 });
  }

  return Response.redirect(pdf_url, 302);
});