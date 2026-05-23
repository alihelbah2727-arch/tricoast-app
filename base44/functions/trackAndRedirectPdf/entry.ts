import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const quote_id = url.searchParams.get('quote_id');
  const customer_email = url.searchParams.get('customer_email');
  const quote_number = url.searchParams.get('quote_number') || '';
  let pdf_url = url.searchParams.get('pdf_url');

  if (!quote_id && !pdf_url) {
    return new Response('Missing quote_id', { status: 400 });
  }

  // Legacy: if pdf_url passed directly with no quote_id, just redirect
  if (!quote_id) {
    return Response.redirect(pdf_url, 302);
  }

  try {
    // createClientFromRequest works even without a user session —
    // asServiceRole provides admin access regardless
    const base44 = createClientFromRequest(req);

    // Generate fresh PDF via the existing getQuotePdfUrl function
    if (!pdf_url) {
      const pdfRes = await base44.asServiceRole.functions.invoke('getQuotePdfUrl', { quote_id });
      pdf_url = pdfRes?.file_url;
    }

    if (!pdf_url) {
      return new Response('Could not generate PDF', { status: 500 });
    }

    // Track the view (best-effort — never block the redirect)
    try {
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
    } catch (_trackErr) {
      // Ignore tracking errors — always redirect
    }
  } catch (err) {
    // If PDF generation failed but we somehow have a url, redirect anyway
    if (pdf_url) return Response.redirect(pdf_url, 302);
    return new Response('Error generating PDF: ' + err.message, { status: 500 });
  }

  return Response.redirect(pdf_url, 302);
});