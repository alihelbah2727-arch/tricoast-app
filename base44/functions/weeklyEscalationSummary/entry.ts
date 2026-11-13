// deno-lint-ignore-file no-explicit-any
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { buildEscalationReportHtml, summarizeEscalations } from '../../shared/escalationReport.ts';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

const DOCRAPTOR_API_KEY = Deno.env.get('DOCRAPTOR_API_KEY');
const REPORT_PERIOD_DAYS = 7;
const APP_URL = 'https://tricoast-os.com';

// Always on the distribution list, alongside every app admin.
const ESCALATION_REPORT_RECIPIENTS = [
  { email: 'Anthony.Bruni@tricoastrenos.com', full_name: 'Anthony Bruni', role: 'admin' },
];

/**
 * Weekly escalation summary: renders the branded escalation report to PDF and
 * emails it to the app's admins plus Anthony Bruni (Escalations).
 *
 * Called by the "Weekly Escalation Summary" workflow, and callable by an admin
 * to send a copy on demand.
 */
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e?.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    if (!DOCRAPTOR_API_KEY) {
      return Response.json({ error: 'DOCRAPTOR_API_KEY not configured' }, { status: 500 });
    }

    const escalations = await base44.asServiceRole.entities.Escalation.list('-created_date', 1000);
    const summary = summarizeEscalations(escalations, REPORT_PERIOD_DAYS);

    const html = buildEscalationReportHtml({
      escalations,
      periodDays: REPORT_PERIOD_DAYS,
      generatedBy: 'Tri Coast OS weekly automation',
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

    const fileName = `Escalation-Summary-${new Date().toISOString().slice(0, 10)}.pdf`;
    const pdfBytes = new Uint8Array(await docRes.arrayBuffer());
    let binaryPdf = '';
    for (let i = 0; i < pdfBytes.length; i += 0x8000) {
      binaryPdf += String.fromCharCode(...pdfBytes.subarray(i, i + 0x8000));
    }
    const pdfBase64 = btoa(binaryPdf);

    // Recipients: every admin user + Anthony Bruni, de-duplicated by address.
    const admins = await base44.asServiceRole.entities.User.filter({ role: 'admin' });
    const candidates = [...admins, ...ESCALATION_REPORT_RECIPIENTS];
    const allowed = await filterRecipientsByNotificationRule(
      base44,
      'escalation_weekly_summary',
      candidates,
    );

    const seen = new Set();
    const recipients = [];
    for (const person of allowed) {
      const email = String(person?.email || '').trim();
      if (!email) continue;
      const key = email.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      recipients.push({ email, name: person.full_name || person.email.split('@')[0] });
    }

    if (recipients.length === 0) {
      return Response.json({
        message: 'No recipients configured (or escalation_weekly_summary disabled by notification rules).',
      });
    }

    const variables = {
      report_period: summary.periodLabel,
      open_count: String(summary.active.length),
      critical_count: String(summary.criticalOrHigh.length),
      new_count: String(summary.raisedInPeriod.length),
      resolved_count: String(summary.resolvedInPeriod.length),
      issue_date: new Date().toLocaleDateString('en-CA', {
        timeZone: 'America/Toronto',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
      cta_url: `${APP_URL}/escalations`,
    };

    const results = await Promise.allSettled(
      recipients.map((recipient) =>
        base44.asServiceRole.integrations.Core.SendEmail({
          from_name: 'Tri Coast OS Escalations',
          to: recipient.email,
          template_name: 'EscalationSummary',
          category: 'transactional',
          variables,
          attachments: [{ filename: fileName, content: pdfBase64 }],
        }),
      ),
    );

    const sent = [];
    const failed = [];
    results.forEach((result, index) => {
      const recipient = recipients[index];
      if (result.status === 'fulfilled' && result.value?.success !== false) {
        sent.push(recipient.email);
      } else {
        const reason = result.status === 'fulfilled'
          ? result.value?.reason || result.value?.message || 'not sent'
          : result.reason?.message || 'send error';
        failed.push({ email: recipient.email, reason });
        console.error(`weeklyEscalationSummary: ${recipient.email} failed — ${reason}`);
      }
    });

    return Response.json({
      success: failed.length === 0,
      sent_to: sent,
      failed,
      period: summary.periodLabel,
      active: summary.active.length,
    });
  } catch (error: any) {
    console.error('weeklyEscalationSummary error:', error);
    return Response.json({ error: error?.message || 'Weekly escalation summary failed' }, { status: 500 });
  }
}