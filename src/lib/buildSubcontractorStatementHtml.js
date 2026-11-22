import { formatCurrency } from '@/lib/quoteUtils';
import { safeFormatDate } from '@/lib/subcontractorPayables';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const num = (v) => Number(v) || 0;
const jobBalance = (job) => (job.balance !== undefined ? num(job.balance) : num(job.amount));

const BRAND = '#f35f20';
const INK = '#141d2e';
const MUTED = '#6a7181';
const LINE = '#e5e7eb';
const TINT = '#f6f7f9';

/**
 * Builds the printable subcontractor payment statement: one branded A4-width
 * document listing ONLY the jobs Finance selected, with the matching totals.
 * Returns an HTML string (inline styles only) ready to be rasterised to PDF.
 */
export function buildSubcontractorStatementHtml({ payable, jobs, totals, preparedBy, note, generatedAt }) {
  const rows = jobs.map((job) => `
    <tr>
      <td style="padding:9px 10px;border-bottom:1px solid ${LINE};font-size:11px;color:${INK};font-family:'Courier New',monospace;font-weight:700;">${esc(job.quoteNumber || '—')}</td>
      <td style="padding:9px 10px;border-bottom:1px solid ${LINE};font-size:11px;color:${INK};">${esc(job.customerName || '—')}</td>
      <td style="padding:9px 10px;border-bottom:1px solid ${LINE};font-size:11px;color:${INK};">${esc(job.trade || '—')}</td>
      <td style="padding:9px 10px;border-bottom:1px solid ${LINE};font-size:11px;color:${MUTED};white-space:nowrap;">${esc(safeFormatDate(job.quoteDate))}</td>
      <td style="padding:9px 10px;border-bottom:1px solid ${LINE};font-size:11px;color:${INK};text-align:right;white-space:nowrap;">${esc(formatCurrency(num(job.jobTotal)))}</td>
      <td style="padding:9px 10px;border-bottom:1px solid ${LINE};font-size:11px;color:${INK};text-align:right;white-space:nowrap;">${esc(formatCurrency(num(job.paid)))}</td>
      <td style="padding:9px 10px;border-bottom:1px solid ${LINE};font-size:11px;color:${INK};text-align:right;white-space:nowrap;">${num(job.recordedExtras) ? esc(formatCurrency(num(job.recordedExtras))) : '—'}</td>
      <td style="padding:9px 10px;border-bottom:1px solid ${LINE};font-size:11px;color:${INK};text-align:right;white-space:nowrap;font-weight:700;">${esc(formatCurrency(jobBalance(job)))}</td>
    </tr>`).join('');

  const tile = (label, value, color) => `
    <td style="width:25%;padding:12px 14px;border:1px solid ${LINE};border-radius:10px;background:#ffffff;vertical-align:top;">
      <div style="font-size:8.5px;letter-spacing:0.08em;text-transform:uppercase;color:${MUTED};font-weight:700;">${esc(label)}</div>
      <div style="font-size:15px;font-weight:700;color:${color};margin-top:4px;white-space:nowrap;">${esc(value)}</div>
    </td>`;

  return `
  <div style="width:794px;box-sizing:border-box;background:#ffffff;color:${INK};font-family:Inter,Helvetica,Arial,sans-serif;padding:0 0 28px;">
    <div style="background:${BRAND};color:#000000;padding:24px 36px;">
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
        <tr>
          <td style="vertical-align:middle;">
            <div style="font-size:17px;font-weight:800;letter-spacing:0.04em;">TRI COAST HOME SERVICES</div>
            <div style="font-size:10.5px;opacity:0.8;margin-top:3px;">Subcontractor Payment Statement</div>
          </td>
          <td style="text-align:right;vertical-align:middle;">
            <div style="font-size:9px;letter-spacing:0.1em;text-transform:uppercase;opacity:0.8;">Statement date</div>
            <div style="font-size:12px;font-weight:700;">${esc(generatedAt)}</div>
          </td>
        </tr>
      </table>
    </div>

    <div style="padding:26px 36px 0;">
      <div style="font-size:9px;letter-spacing:0.1em;text-transform:uppercase;color:${MUTED};font-weight:700;">Prepared for</div>
      <div style="font-size:20px;font-weight:700;margin-top:4px;">${esc(payable.name || 'Subcontractor')}</div>
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="margin-top:14px;">
        <tr>
          <td style="width:33%;vertical-align:top;">
            <div style="font-size:9px;text-transform:uppercase;letter-spacing:0.08em;color:${MUTED};font-weight:700;">Trade</div>
            <div style="font-size:11.5px;margin-top:3px;">${esc(payable.trade || 'Multiple')}</div>
          </td>
          <td style="width:33%;vertical-align:top;">
            <div style="font-size:9px;text-transform:uppercase;letter-spacing:0.08em;color:${MUTED};font-weight:700;">Email</div>
            <div style="font-size:11.5px;margin-top:3px;">${esc(payable.email || '—')}</div>
          </td>
          <td style="width:34%;vertical-align:top;">
            <div style="font-size:9px;text-transform:uppercase;letter-spacing:0.08em;color:${MUTED};font-weight:700;">Prepared by</div>
            <div style="font-size:11.5px;margin-top:3px;">${esc(preparedBy || '—')}</div>
          </td>
        </tr>
      </table>
    </div>

    <div style="padding:22px 36px 0;">
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="border-spacing:8px 0;margin:0 -8px;">
        <tr>
          ${tile('Contract value', formatCurrency(totals.contract), INK)}
          ${tile('Paid to date', formatCurrency(totals.paid), '#047857')}
          ${tile('Extras', formatCurrency(totals.extras), '#7e22ce')}
          ${tile('Balance owing', formatCurrency(totals.balance), '#b45309')}
        </tr>
      </table>
    </div>

    <div style="padding:24px 36px 0;">
      <div style="font-size:9px;letter-spacing:0.1em;text-transform:uppercase;color:${MUTED};font-weight:700;margin-bottom:8px;">
        Jobs included (${jobs.length})
      </div>
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="border:1px solid ${LINE};border-radius:10px;border-collapse:separate;overflow:hidden;">
        <thead>
          <tr style="background:${TINT};">
            <th style="padding:9px 10px;text-align:left;font-size:8.5px;letter-spacing:0.06em;text-transform:uppercase;color:${MUTED};">Quote</th>
            <th style="padding:9px 10px;text-align:left;font-size:8.5px;letter-spacing:0.06em;text-transform:uppercase;color:${MUTED};">Customer</th>
            <th style="padding:9px 10px;text-align:left;font-size:8.5px;letter-spacing:0.06em;text-transform:uppercase;color:${MUTED};">Trade</th>
            <th style="padding:9px 10px;text-align:left;font-size:8.5px;letter-spacing:0.06em;text-transform:uppercase;color:${MUTED};">Date</th>
            <th style="padding:9px 10px;text-align:right;font-size:8.5px;letter-spacing:0.06em;text-transform:uppercase;color:${MUTED};">Contract</th>
            <th style="padding:9px 10px;text-align:right;font-size:8.5px;letter-spacing:0.06em;text-transform:uppercase;color:${MUTED};">Paid</th>
            <th style="padding:9px 10px;text-align:right;font-size:8.5px;letter-spacing:0.06em;text-transform:uppercase;color:${MUTED};">Extras</th>
            <th style="padding:9px 10px;text-align:right;font-size:8.5px;letter-spacing:0.06em;text-transform:uppercase;color:${MUTED};">Balance</th>
          </tr>
        </thead>
        <tbody>
          ${rows || `<tr><td colspan="8" style="padding:16px 10px;font-size:11px;color:${MUTED};">No jobs included.</td></tr>`}
          <tr style="background:${TINT};">
            <td colspan="4" style="padding:10px;font-size:10px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${MUTED};">Totals</td>
            <td style="padding:10px;text-align:right;font-size:11.5px;font-weight:700;">${esc(formatCurrency(totals.contract))}</td>
            <td style="padding:10px;text-align:right;font-size:11.5px;font-weight:700;">${esc(formatCurrency(totals.paid))}</td>
            <td style="padding:10px;text-align:right;font-size:11.5px;font-weight:700;">${esc(formatCurrency(totals.extras))}</td>
            <td style="padding:10px;text-align:right;font-size:11.5px;font-weight:800;color:${BRAND};">${esc(formatCurrency(totals.balance))}</td>
          </tr>
        </tbody>
      </table>
    </div>

    ${note ? `
    <div style="padding:20px 36px 0;">
      <div style="font-size:9px;letter-spacing:0.1em;text-transform:uppercase;color:${MUTED};font-weight:700;margin-bottom:6px;">Notes</div>
      <div style="border:1px solid ${LINE};border-radius:10px;padding:12px 14px;font-size:11px;line-height:1.6;white-space:pre-wrap;">${esc(note)}</div>
    </div>` : ''}

    <div style="padding:22px 36px 0;">
      <div style="border-top:1px solid ${LINE};padding-top:12px;font-size:9.5px;line-height:1.6;color:${MUTED};">
        Please contact Tri Coast Finance if anything above does not match your records.<br />
        Statement generated ${esc(generatedAt)} · ${esc(payable.name || 'Subcontractor')}${payable.trade ? ` · ${esc(payable.trade)}` : ''}
      </div>
    </div>
  </div>`;
}