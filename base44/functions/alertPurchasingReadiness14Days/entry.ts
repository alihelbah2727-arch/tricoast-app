// Scheduled alert: jobs starting within 14 days that still have one or more
// incomplete critical (non-exception) purchasing checklist items. Notifies the
// purchasing team so they can close gaps before the start date.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import {
  scanPurchasingJobs,
  getAlertRecipients,
  sendAlertEmails,
} from '../../shared/purchasingReadiness.ts';

const DAYS_THRESHOLD = 14;
const RULE_KEY = 'purchasing_readiness_alert';

function fmt(dateStr: string | null): string {
  if (!dateStr) return '—';
  return new Date(dateStr + 'T12:00:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
}

function esc(s: string): string {
  return (s || '').replace(/[&<>"]/g, (c) => ({ '&': '&', '<': '<', '>': '>', '"': '"' }[c] as string));
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const jobs = await scanPurchasingJobs(base44);

    const flagged = jobs
      .filter((j) => j.daysUntilStart !== null && j.daysUntilStart <= DAYS_THRESHOLD && !j.readyForStart && j.incompleteCritical.length > 0)
      .sort((a, b) => (a.daysUntilStart! - b.daysUntilStart!));

    if (flagged.length === 0) {
      return Response.json({ status: 'success', message: 'No jobs starting within 14 days have incomplete critical items.' });
    }

    const recipients = await getAlertRecipients(base44, RULE_KEY, ['po_orderer', 'admin']);
    if (recipients.length === 0) {
      return Response.json({ status: 'success', message: 'No recipients configured.' });
    }

    const rows = flagged.map((j) => {
      const items = j.incompleteCritical.slice(0, 4).map((i) => `<li>${esc(i.label)}</li>`).join('');
      const more = j.incompleteCritical.length > 4 ? `<li>…+${j.incompleteCritical.length - 4} more</li>` : '';
      return `<tr>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;">${esc(j.quote.quote_number || j.quote.id)}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${esc(j.quote.customer_name || '—')}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${fmt(j.startDate)}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;color:${j.daysUntilStart! < 0 ? '#dc2626' : '#b45309'};">${j.daysUntilStart! < 0 ? `${Math.abs(j.daysUntilStart!)}d overdue` : `${j.daysUntilStart}d`}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${j.readinessPct}%</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;"><ul style="margin:0;padding-left:18px;color:#b45309;">${items}${more}</ul></td>
        </tr>`;
    }).join('');

    const html = `<div style="font-family:Arial,sans-serif;max-width:850px;margin:0 auto;color:#1a1a1a;">
      <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
        <h2 style="color:white;margin:0;font-size:18px;">⚠️ Purchasing Readiness Alert — 14 Days Out</h2>
        <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Purchasing — Tri Coast Renovations</p>
      </div>
      <div style="background:#fff8ed;padding:14px 28px;border-bottom:2px solid #f97316;">
        <p style="margin:0;font-size:14px;color:#b45309;">
          <strong>${flagged.length} job(s)</strong> start within ${DAYS_THRESHOLD} days and still have incomplete critical purchasing items.
          Close these gaps in the Purchasing Hub before the job start date.
        </p>
      </div>
      <div style="background:white;padding:20px 28px;">
        <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;font-size:13px;">
          <thead>
            <tr style="background:#f1f5f9;">
              <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;">Quote #</th>
              <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;">Customer</th>
              <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;">Start Date</th>
              <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;">Days Out</th>
              <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;">Readiness</th>
              <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;">Incomplete Critical Items</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div style="background:#f8f9fa;padding:14px 28px;border-radius:0 0 8px 8px;border-top:1px solid #e5e7eb;font-size:11px;color:#999;text-align:center;">Tri Coast Renovations • Purchasing Readiness Alert</div>
    </div>`;

    const subject = `[Purchasing Alert] ${flagged.length} job(s) starting within 14 days have incomplete critical items`;
    const notifMsg = `⚠️ ${flagged.length} job(s) starting within 14 days have incomplete critical purchasing items. Review the Purchasing Hub.`;
    const sent = await sendAlertEmails(base44, recipients, subject, html, notifMsg);

    return Response.json({ status: 'success', message: `Alerted ${sent} recipient(s) about ${flagged.length} job(s).` });
  } catch (error) {
    console.error('alertPurchasingReadiness14Days error:', error);
    return Response.json({ status: 'error', message: error.message }, { status: 500 });
  }
});