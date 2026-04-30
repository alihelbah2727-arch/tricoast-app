import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { to, subject, verbiage, contractHtml, quoteNumber } = await req.json();

    if (!to || !contractHtml) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Generate PDF via DocRaptor
    const docRaptorRes = await fetch('https://docraptor.com/docs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Basic ${btoa(Deno.env.get('DOCRAPTOR_API_KEY') + ':')}`,
      },
      body: JSON.stringify({
        doc: {
          document_content: contractHtml,
          type: 'pdf',
          name: `contract-${quoteNumber}.pdf`,
          test: false,
          prince_options: {
            media: 'print',
          },
        },
      }),
    });

    if (!docRaptorRes.ok) {
      const err = await docRaptorRes.text();
      return Response.json({ error: 'DocRaptor PDF generation failed', details: err }, { status: 500 });
    }

    const pdfBuffer = await docRaptorRes.arrayBuffer();
    const base64Pdf = btoa(String.fromCharCode(...new Uint8Array(pdfBuffer)));

    // Send via Outlook
    const { accessToken } = await base44.asServiceRole.connectors.getConnection('outlook');

    const recipients = Array.isArray(to) ? to : [to];

    const message = {
      subject: subject || `Contract for Signing – ${quoteNumber}`,
      body: {
        contentType: 'HTML',
        content: verbiage ? verbiage.replace(/\n/g, '<br/>') : '',
      },
      toRecipients: recipients.map(email => ({
        emailAddress: { address: email },
      })),
      attachments: [{
        '@odata.type': '#microsoft.graph.fileAttachment',
        name: `contract-${quoteNumber}.pdf`,
        contentType: 'application/pdf',
        contentBytes: base64Pdf,
      }],
    };

    const sendRes = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message }),
    });

    if (!sendRes.ok) {
      const error = await sendRes.text();
      return Response.json({ error: 'Failed to send email', details: error }, { status: 500 });
    }

    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});