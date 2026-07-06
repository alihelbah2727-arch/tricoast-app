import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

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

    const blob = new Blob([html_content], { type: 'text/html' });
    const file = new File([blob], `quote-${quote_number}.html`, { type: 'text/html' });

    const { file_url } = await base44.integrations.Core.UploadFile({ file });

    return Response.json({ success: true, file_url });
  } catch (error) {
    console.error('Error generating quote file:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});