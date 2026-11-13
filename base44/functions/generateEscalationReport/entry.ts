// deno-lint-ignore-file no-explicit-any
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { buildEscalationReportHtml } from '../../shared/escalationReport.ts';

const DOCRAPTOR_API_KEY = Deno.env.get('DOCRAPTOR_API_KEY');

/**
 * Builds the branded Tri Coast OS "Escalation Summary Report" as a PDF and
 * returns a public file URL the caller can open or download.
 *
 * Escalations are read through the caller's own client so row-level security
 * still decides which escalations that user may see in the report.
 */
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e?.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const periodDays = Number(body?.period_days) > 0 ? Number(body.period_days) : 30;

    if (!DOCRAPTOR_API_KEY) {
      return Response.json({ error: 'DOCRAPTOR_API_KEY not configured' }, { status: 500 });
    }

    const escalations = await base44.entities.Escalation.list('-created_date', 500);
    const html = buildEscalationReportHtml({
      escalations,
      periodDays,
      generatedBy: user.full_name || user.email || 'Tri Coast OS',
    });

    const docRes = await fetch('https://docraptor.com/docs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(90000),
      body: JSON.stringify({
        user_credentials: DOCRAPTOR_API_KEY,
        doc: {
          document_content: html,
          name: 'escalation-summary-report.pdf',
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

    const pdfBlob = new Blob([await docRes.arrayBuffer()], { type: 'application/pdf' });
    const pdfFile = new File([pdfBlob], 'escalation-summary-report.pdf', { type: 'application/pdf' });

    // Stored privately; the caller gets a short-lived signed link to open/download it.
    const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file: pdfFile });
    const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({ file_uri, expires_in: 900 });

    return Response.json({ file_url: signed_url, total: escalations.length });
  } catch (error: any) {
    console.error('generateEscalationReport error:', error);
    return Response.json({ error: error?.message || 'Report generation failed' }, { status: 500 });
  }
}