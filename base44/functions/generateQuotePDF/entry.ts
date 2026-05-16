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

    const docraptorKey = Deno.env.get('DOCRAPTOR_API_KEY');

    // Convert HTML to PDF using DocRaptor
    const docraptorRes = await fetch('https://docraptor.com/docs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        user_credentials: docraptorKey,
        doc: {
          document_content: html_content,
          type: 'pdf',
          name: `quote-${quote_number}.pdf`,
          test: false,
          prince_options: {
            media: 'print',
          },
        },
      }),
    });

    if (!docraptorRes.ok) {
      const errText = await docraptorRes.text();
      throw new Error(`DocRaptor error (${docraptorRes.status}): ${errText.substring(0, 300)}`);
    }

    const pdfBytes = await docraptorRes.arrayBuffer();

    // Upload PDF to Base44 storage
    const appId = Deno.env.get('BASE44_APP_ID');
    const authHeader = req.headers.get('Authorization');

    const formData = new FormData();
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    formData.append('file', blob, `quote-${quote_number}.pdf`);

    const uploadRes = await fetch(
      `https://api.base44.com/api/apps/${appId}/integrations/Core/UploadFile`,
      {
        method: 'POST',
        headers: { 'Authorization': authHeader },
        body: formData,
      }
    );

    const responseText = await uploadRes.text();
    if (!uploadRes.ok) {
      throw new Error(`Upload failed (${uploadRes.status}): ${responseText.substring(0, 200)}`);
    }

    const { file_url } = JSON.parse(responseText);
    return Response.json({ success: true, file_url });
  } catch (error) {
    console.error('Error generating quote PDF:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});