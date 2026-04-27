import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { jsPDF } from 'npm:jspdf@4.0.0';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { quoteId } = await req.json();

    if (!quoteId) {
      return Response.json({ error: 'Missing quoteId' }, { status: 400 });
    }

    // Fetch quote data
    const quotes = await base44.entities.Quote.filter({ id: quoteId });
    const quote = quotes[0];

    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    const services = await base44.entities.ServiceLineItem.filter({ quote_id: quoteId });
    const materials = await base44.entities.MaterialLineItem.filter({ quote_id: quoteId });

    // Create PDF
    const doc = new jsPDF();
    let yPosition = 20;

    // Header
    doc.setFontSize(20);
    doc.setTextColor(31, 102, 168);
    doc.text('Tri Coast Renovations', 20, yPosition);
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text('Quote', 20, yPosition + 8);
    yPosition += 20;

    // Quote details
    doc.setFontSize(10);
    doc.setTextColor(50, 50, 50);
    doc.text(`Quote #: ${quote.quote_number}`, 20, yPosition);
    doc.text(`Date: ${quote.quote_date}`, 20, yPosition + 6);
    yPosition += 14;

    // Customer info
    doc.setFontSize(11);
    doc.setFont(undefined, 'bold');
    doc.text('Customer Information', 20, yPosition);
    doc.setFont(undefined, 'normal');
    doc.setFontSize(10);
    yPosition += 6;
    doc.text(`Name: ${quote.customer_name}`, 20, yPosition);
    doc.text(`Email: ${quote.customer_email || ''}`, 20, yPosition + 5);
    doc.text(`Phone: ${quote.customer_phone || ''}`, 20, yPosition + 10);
    yPosition += 18;

    // Services
    if (services.length > 0) {
      doc.setFontSize(11);
      doc.setFont(undefined, 'bold');
      doc.text('Services', 20, yPosition);
      doc.setFont(undefined, 'normal');
      doc.setFontSize(9);
      yPosition += 6;

      services.forEach((service) => {
        if (yPosition > 250) {
          doc.addPage();
          yPosition = 20;
        }
        doc.text(`• ${service.line_item_name}`, 20, yPosition);
        doc.text(`  Qty: ${service.quantity || 1}  Price: $${(service.total_price || 0).toFixed(2)}`, 20, yPosition + 4);
        yPosition += 9;
      });
      yPosition += 4;
    }

    // Materials
    if (materials.length > 0) {
      doc.setFontSize(11);
      doc.setFont(undefined, 'bold');
      doc.text('Materials', 20, yPosition);
      doc.setFont(undefined, 'normal');
      doc.setFontSize(9);
      yPosition += 6;

      materials.forEach((material) => {
        if (yPosition > 250) {
          doc.addPage();
          yPosition = 20;
        }
        doc.text(`• ${material.material}`, 20, yPosition);
        doc.text(`  Qty: ${material.quantity || 1}  Allowance: $${(material.total_allowance || 0).toFixed(2)}`, 20, yPosition + 4);
        yPosition += 9;
      });
    }

    // Add page for totals
    if (yPosition > 230) {
      doc.addPage();
      yPosition = 20;
    } else {
      yPosition += 10;
    }

    // Summary
    doc.setFont(undefined, 'bold');
    doc.setFontSize(10);
    doc.text('Summary', 20, yPosition);
    yPosition += 6;

    doc.setFont(undefined, 'normal');
    doc.setFontSize(9);
    doc.text(`Subtotal: $${(quote.subtotal || 0).toFixed(2)}`, 20, yPosition);
    doc.text(`Tax (${quote.tax_rate || 0}%): $${(quote.tax_amount || 0).toFixed(2)}`, 20, yPosition + 5);
    yPosition += 12;

    doc.setFont(undefined, 'bold');
    doc.setFontSize(11);
    doc.text(`Total: $${(quote.total || 0).toFixed(2)}`, 20, yPosition);

    // Get PDF as Blob and upload via multipart form
    const pdfBytes = new Uint8Array(doc.output('arraybuffer'));
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });

    const formData = new FormData();
    formData.append('file', blob, `quote-${quote.quote_number}.pdf`);

    const appId = Deno.env.get('BASE44_APP_ID');
    const uploadRes = await fetch(`https://api.base44.com/api/apps/${appId}/integrations/Core/UploadFile`, {
      method: 'POST',
      headers: {
        'Authorization': req.headers.get('Authorization'),
      },
      body: formData,
    });

    if (!uploadRes.ok) {
      const err = await uploadRes.text();
      throw new Error(`Upload failed: ${err}`);
    }

    const { file_url } = await uploadRes.json();

    return Response.json({
      success: true,
      file_url,
      quote_number: quote.quote_number,
    });
  } catch (error) {
    console.error('Error generating PDF:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});