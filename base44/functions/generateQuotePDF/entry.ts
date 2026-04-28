import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { html_content, quote_number } = await req.json();

    if (!html_content) {
      return Response.json({ error: 'Missing html_content' }, { status: 400 });
    }

    const DOCRAPTOR_API_KEY = Deno.env.get('DOCRAPTOR_API_KEY');

    // Generate PDF via DocRaptor
    const docRaptorRes = await fetch('https://docraptor.com/docs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_credentials: DOCRAPTOR_API_KEY,
        doc: {
          document_content: html_content,
          type: 'pdf',
          name: `quote-${quote_number}.pdf`,
          prince_options: { media: 'print' },
        },
      }),
    });

    if (!docRaptorRes.ok) {
      const errText = await docRaptorRes.text();
      throw new Error(`DocRaptor error: ${errText}`);
    }

    const pdfBuffer = await docRaptorRes.arrayBuffer();
    const pdfBlob = new Blob([pdfBuffer], { type: 'application/pdf' });

    // Upload PDF to Base44
    const appId = Deno.env.get('BASE44_APP_ID');
    const formData = new FormData();
    formData.append('file', pdfBlob, `quote-${quote_number}.pdf`);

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

    return Response.json({ success: true, file_url });
  } catch (error) {
    console.error('Error generating PDF:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});