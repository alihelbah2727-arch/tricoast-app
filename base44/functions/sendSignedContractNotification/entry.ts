import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildContractHTMLForQuote } from '../../shared/contractBuilders.ts';
import { localizeQuoteServicesFr } from '../../shared/catalogFrench.ts';
import { htmlToPdfBase64 } from '../../shared/pdfEmail.ts';
import { normalizeEmailList, normalizeEmail } from '../../shared/normalizeEmail.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    const quoteId = body?.event?.entity_id || body?.quote_id;

    if (!quoteId) {
      return Response.json({ error: 'Missing quote_id' }, { status: 400 });
    }

    // Fetch all data concurrently — quote, services, materials
    const [quotes, services, materials] = await Promise.all([
      base44.asServiceRole.entities.Quote.filter({ id: quoteId }),
      base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quoteId }),
      base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quoteId }),
    ]);

    const quote = quotes[0];
    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    // Only send if customer has signed
    if (!quote.customer_signature) {
      return Response.json({ skipped: true, reason: 'No customer signature yet' });
    }

    // Fetch merged source quotes so the contract matches the preview exactly (incl. merged breakdown)
    const mergedFromIds = quote.merged_from_quote_ids || [];
    let sourceQuotes = [];
    if (mergedFromIds.length > 0) {
      sourceQuotes = (await Promise.all(
        mergedFromIds.map((qid) =>
          base44.asServiceRole.entities.Quote.filter({ id: qid }).then((r) => r[0])
        )
      )).filter(Boolean);
    }

    // Build the contract HTML with the SAME builder the preview uses, then render to a PDF.
    // A Quebec / French quote contracts in the reviewed French catalog wording.
    const documentServices = await localizeQuoteServicesFr(base44, quote, services).catch(() => services);
    const contractHtml = buildContractHTMLForQuote(quote, documentServices, materials, sourceQuotes);
    const contractPdfBase64 = await htmlToPdfBase64(contractHtml);
    const logoUrl = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png';
    const contractAttachment = {
      filename: `signed-contract-${quote.quote_number || quoteId}.pdf`,
      content: contractPdfBase64,
    };

    // --- 1. Alert the sales rep immediately ---
    if (quote.sales_rep_email) {
      const repEmailBody = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
          <div style="text-align:center;margin-bottom:20px;">
            <img src="${logoUrl}" alt="Tri Coast Renovations" style="max-width:200px;height:auto;" />
          </div>
          <div style="background:#e8f5e9;border-left:4px solid #2e7d32;padding:16px 20px;border-radius:4px;margin-bottom:20px;">
            <p style="margin:0;font-size:18px;font-weight:bold;color:#2e7d32;">🎉 Deal Signed! Contract Approved</p>
          </div>
          <p>Hi ${quote.sales_rep_name || 'there'},</p>
          <p><strong>${quote.customer_name}</strong> has officially signed their contract for a <strong>${quote.renovation_type}</strong>.</p>
          <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;">
            <tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;width:40%;">Quote #</td><td style="padding:8px;border:1px solid #e0e0e0;">${quote.quote_number}</td></tr>
            <tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;">Customer</td><td style="padding:8px;border:1px solid #e0e0e0;">${quote.customer_name}</td></tr>
            <tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;">Renovation Type</td><td style="padding:8px;border:1px solid #e0e0e0;">${quote.renovation_type}</td></tr>
            <tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;">Contract Total</td><td style="padding:8px;border:1px solid #e0e0e0;font-weight:bold;color:#2e7d32;">$${(quote.total || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}</td></tr>
            <tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;">Date Signed</td><td style="padding:8px;border:1px solid #e0e0e0;">${quote.customer_signature_date || 'Today'}</td></tr>
            ${quote.customer_address ? `<tr><td style="padding:8px;background:#f5f5f5;font-weight:bold;">Address</td><td style="padding:8px;border:1px solid #e0e0e0;">${quote.customer_address}</td></tr>` : ''}
          </table>
          <p>The signed contract is attached. Please follow up with the customer and begin scheduling next steps.</p>
          <br/>
          <p style="color:#666;font-size:12px;">Tri Coast Renovations · Home Depot Authorized Contractor</p>
        </div>
      `;

      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'Tri Coast Renovations <noreply@tricoast-os.com>',
          to: [normalizeEmail(quote.sales_rep_email)],
          subject: `🎉 Contract Signed – ${quote.customer_name} – ${quote.quote_number}`,
          html: repEmailBody,
          attachments: [contractAttachment],
        }),
      });
    }

    // --- 2. Send contract copy to the customer ---
    const customerRecipients = [quote.customer_email].filter(Boolean);
    if (customerRecipients.length === 0) {
      return Response.json({ success: true, repNotified: quote.sales_rep_email, note: 'No customer email on file.' });
    }

    const customerEmailBody = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
        <div style="text-align:center;margin-bottom:20px;">
          <img src="${logoUrl}" alt="Tri Coast Renovations" style="max-width:200px;height:auto;" />
        </div>
        <p>Hi ${quote.customer_name || 'there'},</p>
        <p>Thank you for signing your contract with Tri Coast Renovations! Please find your signed contract attached for your records.</p>
        <p>Your consultant <strong>${quote.sales_rep_name || 'your sales representative'}</strong> will be in touch shortly to discuss next steps.</p>
        <br/>
        <p>Thank you,<br/>Tri Coast Renovations</p>
        <p style="color:#666;font-size:12px;">1-888-510-RENO (7366) · Home Depot Authorized Contractor</p>
      </div>
    `;

    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Tri Coast Renovations <noreply@tricoast-os.com>',
        to: normalizeEmailList(customerRecipients),
        subject: `Your Signed Contract – ${quote.renovation_type} – ${quote.quote_number}`,
        html: customerEmailBody,
        attachments: [contractAttachment],
      }),
    });

    if (!resendRes.ok) {
      const err = await resendRes.text();
      return Response.json({ error: 'Failed to send customer email', details: err }, { status: 500 });
    }

    return Response.json({ success: true, repNotified: quote.sales_rep_email, customerNotified: quote.customer_email });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});