import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const DOCRAPTOR_API_KEY = Deno.env.get('DOCRAPTOR_API_KEY');

const TRADE_COLORS = {
  Labour:     '#1B2A4A',
  Plumbing:   '#1B6CA8',
  Electrical: '#D4AC0D',
  HVAC:       '#1B8A4A',
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { html_content, quote_number, trade } = await req.json();
    if (!html_content) return Response.json({ error: 'Missing html_content' }, { status: 400 });

    const docraptorRes = await fetch('https://docraptor.com/docs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_credentials: DOCRAPTOR_API_KEY,
        doc: {
          document_content: html_content,
          type: 'pdf',
          test: false,
          prince_options: { media: 'print' },
        },
      }),
    });

    if (!docraptorRes.ok) {
      const errText = await docraptorRes.text();
      console.error('DocRaptor error:', errText);
      return Response.json({ error: 'PDF generation failed', details: errText }, { status: 500 });
    }

    const pdfBuffer = await docraptorRes.arrayBuffer();
    const pdfBlob = new Blob([pdfBuffer], { type: 'application/pdf' });
    const safeName = (str) => (str || '').replace(/[^a-zA-Z0-9]/g, '_');
    const pdfFileName = `scope-${safeName(trade)}-${safeName(quote_number)}.pdf`;
    const pdfFile = new File([pdfBlob], pdfFileName, { type: 'application/pdf' });

    const uploadResult = await base44.asServiceRole.integrations.Core.UploadFile({ file: pdfFile });
    return Response.json({ file_url: uploadResult.file_url });
  } catch (error) {
    console.error('getTradeScopePdfUrl error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});