// deno-lint-ignore-file no-undef
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const DOCRAPTOR_API_KEY = Deno.env.get('DOCRAPTOR_API_KEY');

/**
 * Renders a supplied PO HTML document into a PDF via DocRaptor, uploads it to
 * app storage, and returns a public `file_url` the caller can download.
 *
 * The PO HTML is built client-side (src/lib/poHtmlUtils.generateFinishedPOHtml)
 * so this function stays a thin pass-through: HTML -> PDF -> public URL.
 *
 * Accessible to any authenticated role that can read the source quote
 * (admin, sales_manager, po_orderer, etc.) — no role gating here because the
 * upstream Purchasing Action Menu is what controls visibility.
 */
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { po_html, po_filename } = await req.json();
    if (!po_html) return Response.json({ error: 'Missing po_html' }, { status: 400 });
    if (!DOCRAPTOR_API_KEY) {
      return Response.json({ error: 'DOCRAPTOR_API_KEY not configured' }, { status: 500 });
    }

    const docRes = await fetch('https://docraptor.com/docs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_credentials: DOCRAPTOR_API_KEY,
        doc: {
          document_content: po_html,
          type: 'pdf',
          test: false,
          prince_options: { media: 'print' },
        },
      }),
    });

    if (!docRes.ok) {
      const err = await docRes.text();
      return Response.json({ error: 'DocRaptor error: ' + err }, { status: 502 });
    }

    const pdfBuffer = await docRes.arrayBuffer();
    const pdfBlob = new Blob([pdfBuffer], { type: 'application/pdf' });
    const safeName = (po_filename || 'PO.pdf').replace(/[^a-zA-Z0-9.\-_]/g, '_');
    const pdfFile = new File([pdfBlob], safeName, { type: 'application/pdf' });

    const uploadResult = await base44.asServiceRole.integrations.Core.UploadFile({ file: pdfFile });
    return Response.json({ file_url: uploadResult.file_url });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}