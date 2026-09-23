// Scheduled alert: jobs starting within 10 days that have a purchase order
// still pending approval. Notifies finance / admin / contract_admin so the
// approval is resolved before the job start date.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import {
  scanPurchasingJobs,
  getAlertRecipients,
  sendAlertEmails,
} from '../../shared/purchasingReadiness.ts';

const DAYS_THRESHOLD = 10;
const RULE_KEY = 'unapproved_po_alert';

function fmt(dateStr: string | null): string {
  if (!dateStr) return '—';
  return new Date(dateStr + 'T12:00:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
}

function money(n: any): string {
  const v = Number(n) || 0;
  return v.toLocaleString('en-CA', { style: 'currency', currency: 'CAD' });
}

function esc(s: string): string {
  return (s || '').replace(/[&<>"]/g, (c) => ({ '&': '&', '<': '<', '>': '>', '"': '"' }[c] as string));
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const jobs = await scanPurchasingJobs(base44);

    const flagged = jobs
      .filter((j) => j.daysUntilStart !== null && j.daysUntilStart <= DAYS_THRESHOLD && j.pendingApproval)
      .sort((a, b) => (a.daysUntilStart! - b.daysUntilStart!));

    if (flagged.length === 0) {
      return Response.json({ status: 'success', message: 'No jobs starting within 10 days have an unapproved PO.' });
    }

    const recipients = await getAlertRecipients(base44, RULE_KEY, ['finance', 'admin', 'contract_admin']);
    if (recipients.length === 0) {
      return Response.json({ status: 'success', message: 'No recipients configured.' });
    }

    const rows = flagged.map((j) => `<tr>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;">${esc(j.quote.quote_number || j.quote.id)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${esc(j.quote.customer_name || '—')}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${fmt(j.startDate)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;color:${j.daysUntilStart! < 0 ? '#dc2626' : '#b45309'};">${j.daysUntilStart! < 0 ? `${Math.abs(j.daysUntilStart!)}d overdue` : `${j.daysUntilStart}d`}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${esc(j.mo?.order_number || '—')}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;">${money(j.mo?.total_amount)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#7c3aed;font-weight:600;">Pending Approval</td>
      </tr>`).join('');

    const html = `<div style="font-family:Arial,sans-serif;max-width:850px;margin:0 auto;color:#1a1a1a;">
      <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
        <h2 style="color:white;margin:0;font-size:18px;">🧾 Unapproved PO Alert — 10 Days Out</h2>
        <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Finance — Tri Coast Renovations</p>
      </div>
      <div style="background:#fff8ed;padding:14px 28px;border-bottom:2px solid #f97316;">
        <p style="margin:0;font-size:14px;color:#b45309;">
          <strong>${flagged.length} job(s)</strong> start within ${DAYS_THRESHOLD} days and have a purchase order still pending approval.
          Approve or resolve these POs before the job start date to avoid procurement delays.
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
              <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;">PO #</th>
              <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;">PO Total</th>
              <th style="padding:8px 12px;text-align:left;color:#555;font-size:11px;text-transform:uppercase;">Status</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div style="background:#f8f9fa;padding:14px 28px;border-radius:0 0 8px 8px;border-top:1px solid #e5e7eb;font-size:11px;color:#999;text-align:center;">Tri Coast Renovations • Unapproved PO Alert</div>
    </div>`;

    const subject = `[Finance Alert] ${flagged.length} unapproved PO(s) for jobs starting within 10 days`;
    const notifMsg = `🧾 ${flagged.length} job(s) starting within 10 days have an unapproved PO. Approve these before the start date.`;
    const sent = await sendAlertEmails(base44, recipients, subject, html, notifMsg);

    return Response.json({ status: 'success', message: `Alerted ${sent} recipient(s) about ${flagged.length} unapproved PO(s).` });
  } catch (error) {
    console.error('alertUnapprovedPO10Days error:', error);
    return Response.json({ status: 'error', message: error.message }, { status: 500 });
  }
});