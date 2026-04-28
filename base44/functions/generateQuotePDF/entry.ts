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

    const appId = Deno.env.get('BASE44_APP_ID');
    const htmlBlob = new Blob([html_content], { type: 'text/html' });
    const formData = new FormData();
    formData.append('file', htmlBlob, `quote-${quote_number}.html`);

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
    console.error('Error generating quote file:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});