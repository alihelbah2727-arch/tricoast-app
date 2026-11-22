/**
 * Branded "Escalation Summary Report" document, shared by the on-demand PDF
 * download (generateEscalationReport) and the weekly email (weeklyEscalationSummary)
 * so both always render the identical report.
 *
 * The output is a print-ready HTML document: DocRaptor turns it into the PDF,
 * and the same numbers feed the email variables via summarizeEscalations().
 */

export const ESCALATION_REPORT_TITLE = 'Escalation Summary Report';
export const ESCALATION_REPORT_BRAND = 'Tri Coast OS';
export const ESCALATION_REPORT_LOGO =
  'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/7d79be8af_download6.png';
const TIME_ZONE = 'America/Toronto';
const ACTIVE_STATUSES = ['Open', 'In Progress'];

const esc = (value) =>
  String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

const fmtDate = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-CA', {
    timeZone: TIME_ZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const truncate = (value, max) => {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return text.slice(0, max - 1).trimEnd() + '…';
};

const daysOpen = (escalation) => {
  const from = escalation.date_raised || escalation.created_date;
  if (!from) return null;
  const start = new Date(from).getTime();
  if (Number.isNaN(start)) return null;
  return Math.max(0, Math.floor((Date.now() - start) / 86400000));
};

const resolvedOn = (escalation) => escalation.date_resolved || escalation.resolved_date || null;

/** Period label + ISO boundaries for the trailing `periodDays` window. */
export function reportPeriod(periodDays = 7) {
  const days = Number(periodDays) > 0 ? Number(periodDays) : 7;
  const end = new Date();
  const start = new Date(end.getTime() - days * 86400000);
  const label = `${fmtDate(start)} – ${fmtDate(end)}`;
  return { days, start, end, label };
}

/**
 * Splits the escalation set into the buckets the report shows:
 * everything still active (as of now), plus what was raised / resolved inside
 * the reporting window.
 */
export function summarizeEscalations(escalations = [], periodDays = 7) {
  const { days, start, end, label } = reportPeriod(periodDays);
  const active = escalations.filter((e) => ACTIVE_STATUSES.includes(e.status));
  const resolvedInPeriod = escalations.filter((e) => {
    if (ACTIVE_STATUSES.includes(e.status)) return false;
    const when = resolvedOn(e);
    if (!when) return false;
    const d = new Date(when).getTime();
    return !Number.isNaN(d) && d >= start.getTime() && d <= end.getTime();
  });
  const raisedInPeriod = escalations.filter((e) => {
    const from = new Date(e.date_raised || e.created_date || 0).getTime();
    return !Number.isNaN(from) && from >= start.getTime() && from <= end.getTime();
  });

  return {
    periodLabel: label,
    periodDays: days,
    total: escalations.length,
    active,
    open: escalations.filter((e) => e.status === 'Open'),
    inProgress: escalations.filter((e) => e.status === 'In Progress'),
    criticalOrHigh: active.filter((e) => ['Critical', 'High'].includes(e.priority)),
    resolvedInPeriod,
    raisedInPeriod,
    endDate: end,
  };
}

const priorityStyle = (priority) => {
  switch (priority) {
    case 'Critical':
      return 'background:#fde7e7;color:#b42318;';
    case 'High':
      return 'background:#fdf0e4;color:#b54708;';
    case 'Medium':
      return 'background:#fef7e0;color:#8a6100;';
    default:
      return 'background:#eef1f5;color:#4a5568;';
  }
};

const statusStyle = (status) => {
  switch (status) {
    case 'Open':
      return 'background:#e8f0fe;color:#1a4d8f;';
    case 'In Progress':
      return 'background:#fef3e2;color:#8a6100;';
    default:
      return 'background:#e9f7ef;color:#1e7a45;';
  }
};

const pill = (text, style) =>
  `<span style="display:inline-block;padding:3px 9px;border-radius:999px;font-size:9px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;${style}">${esc(text || '—')}</span>`;

const activeRows = (rows) =>
  rows
    .map((e) => `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;">${pill(e.priority || 'Medium', priorityStyle(e.priority))}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;">
            <div style="font-weight:600;color:#141d2e;">${esc(e.title || 'Untitled escalation')}</div>
            ${e.description ? `<div style="font-size:10px;color:#6a7181;margin-top:2px;">${esc(truncate(e.description, 130))}</div>` : ''}
          </td>
          <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#3d4657;">${esc(e.customer_name || '—')}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#3d4657;">${esc(e.quote_number || '—')}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;">${pill(e.status, statusStyle(e.status))}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#3d4657;">${esc(e.assigned_to || 'Unassigned')}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#3d4657;white-space:nowrap;">${fmtDate(e.date_raised || e.created_date)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#3d4657;text-align:right;white-space:nowrap;">${daysOpen(e) === null ? '—' : daysOpen(e) + 'd'}</td>
        </tr>`)
    .join('');

const resolvedRows = (rows) =>
  rows
    .map((e) => `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;">
            <div style="font-weight:600;color:#141d2e;">${esc(e.title || 'Untitled escalation')}</div>
            ${e.resolution || e.resolution_notes
              ? `<div style="font-size:10px;color:#6a7181;margin-top:2px;">${esc(truncate(e.resolution || e.resolution_notes, 180))}</div>`
              : ''}
          </td>
          <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#3d4657;">${esc(e.customer_name || '—')}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#3d4657;">${esc(e.quote_number || '—')}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#3d4657;">${esc(e.validity || '—')}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;vertical-align:top;color:#3d4657;white-space:nowrap;">${fmtDate(resolvedOn(e))}</td>
        </tr>`)
    .join('');

const detailBlocks = (rows) =>
  rows
    .map((e) => `
        <div style="border:1px solid #e5e7eb;border-left:3px solid #f35f20;border-radius:8px;padding:12px 14px;margin:0 0 10px;">
          <div style="font-size:12px;font-weight:700;color:#141d2e;">${esc(e.title || 'Untitled escalation')}
            <span style="font-weight:500;color:#6a7181;">· ${esc(e.customer_name || '—')}${e.quote_number ? ' · ' + esc(e.quote_number) : ''}</span>
          </div>
          <div style="margin-top:4px;">${pill(e.priority || 'Medium', priorityStyle(e.priority))}</div>
          ${e.description ? `<div style="font-size:10.5px;color:#3d4657;line-height:1.5;margin-top:6px;"><strong style="color:#141d2e;">Issue:</strong> ${esc(truncate(e.description, 420))}</div>` : ''}
          ${e.investigation ? `<div style="font-size:10.5px;color:#3d4657;line-height:1.5;margin-top:3px;"><strong style="color:#141d2e;">Investigation:</strong> ${esc(truncate(e.investigation, 320))}</div>` : ''}
          ${e.escalation_notes ? `<div style="font-size:10.5px;color:#3d4657;line-height:1.5;margin-top:3px;"><strong style="color:#141d2e;">Notes:</strong> ${esc(truncate(e.escalation_notes, 260))}</div>` : ''}
        </div>`)
    .join('');

const tableHead = (columns) =>
  `<thead><tr style="background:#f6f7f9;">${columns
    .map(
      (c) =>
        `<th style="padding:8px 12px;text-align:${c.align || 'left'};font-size:8.5px;letter-spacing:0.08em;text-transform:uppercase;color:#6a7181;border-bottom:1px solid #e5e7eb;">${esc(c.label)}</th>`,
    )
    .join('')}</tr></thead>`;

const statTile = (value, label, tint) => `
  <td style="width:25%;padding:0 6px;vertical-align:top;">
    <div style="background:${tint};border-radius:10px;padding:12px 14px;">
      <div style="font-size:22px;font-weight:700;color:#141d2e;line-height:1;">${esc(value)}</div>
      <div style="font-size:8.5px;letter-spacing:0.08em;text-transform:uppercase;color:#6a7181;margin-top:5px;">${esc(label)}</div>
    </div>
  </td>`;

/**
 * Builds the full print-ready HTML for the branded escalation summary PDF.
 */
export function buildEscalationReportHtml({ escalations = [], periodDays = 7, generatedBy = 'Tri Coast OS' } = {}) {
  const summary = summarizeEscalations(escalations, periodDays);
  const generatedAt = new Date().toLocaleString('en-CA', {
    timeZone: TIME_ZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const activeSorted = [...summary.active].sort((a, b) => {
    const order = { Critical: 0, High: 1, Medium: 2, Low: 3 };
    const diff = (order[a.priority] ?? 9) - (order[b.priority] ?? 9);
    if (diff !== 0) return diff;
    return new Date(b.date_raised || b.created_date || 0).getTime() - new Date(a.date_raised || a.created_date || 0).getTime();
  });
  const spotlight = activeSorted.filter((e) => ['Critical', 'High'].includes(e.priority)).slice(0, 8);

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(ESCALATION_REPORT_TITLE)}</title>
<style>
  @page { size: Letter; margin: 14mm 12mm; }
  body { font-family: Inter, Helvetica, Arial, sans-serif; color: #141d2e; margin: 0; font-size: 11px; }
  table { border-collapse: collapse; width: 100%; }
  .head { background: ${'#f35f20'}; border-radius: 10px; padding: 20px 22px; }
  .band-title { font-size: 25px; font-weight: 800; letter-spacing: -0.01em; margin: 12px 0 0; color: #000; }
  .eyebrow { font-size: 9px; letter-spacing: 0.22em; text-transform: uppercase; font-weight: 700; color: #000; }
  h2 { font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: #141d2e; border-top: 3px solid #141d2e; padding-top: 8px; margin: 22px 0 10px; }
  tbody tr:nth-child(even) { background: #fbfbfc; }
  tr { page-break-inside: avoid; }
</style>
</head>
<body>
  <div class="head">
    <img src="${ESCALATION_REPORT_LOGO}" alt="${esc(ESCALATION_REPORT_BRAND)}" width="34" style="display:block;" />
    <div class="eyebrow" style="margin-top:10px;">${esc(ESCALATION_REPORT_BRAND)} &#183; ${esc(generatedAt)}</div>
    <div style="border-top:1px solid #000;margin:10px 0 0;"></div>
    <div class="band-title">${esc(ESCALATION_REPORT_TITLE)}</div>
    <div style="font-size:11px;font-weight:600;color:#000;margin-top:6px;">Reporting period: ${esc(summary.periodLabel)}</div>
  </div>

  <table style="margin-top:16px;"><tr>
    ${statTile(summary.active.length, 'Active escalations', '#eef3fb')}
    ${statTile(summary.criticalOrHigh.length, 'Critical / high open', summary.criticalOrHigh.length > 0 ? '#fdeceb' : '#eef1f5')}
    ${statTile(summary.raisedInPeriod.length, 'Raised this period', '#fef7e6')}
    ${statTile(summary.resolvedInPeriod.length, 'Resolved this period', '#e9f7ef')}
  </tr></table>

  <h2>Active escalations (${summary.active.length})</h2>
  ${summary.active.length === 0
    ? `<p style="color:#3d4657;font-size:11px;padding:10px 0;">No escalations are currently open. Every tracked issue has been resolved or closed.</p>`
    : `<table>${tableHead([
        { label: 'Priority' },
        { label: 'Escalation' },
        { label: 'Customer' },
        { label: 'Quote #' },
        { label: 'Status' },
        { label: 'Owner' },
        { label: 'Raised' },
        { label: 'Age', align: 'right' },
      ])}<tbody>${activeRows(activeSorted)}</tbody></table>`}

  ${spotlight.length > 0
    ? `<h2>Critical &amp; high priority detail</h2>${detailBlocks(spotlight)}`
    : ''}

  <h2>Resolved in this period (${summary.resolvedInPeriod.length})</h2>
  ${summary.resolvedInPeriod.length === 0
    ? `<p style="color:#3d4657;font-size:11px;padding:10px 0;">No escalations were resolved in this reporting period.</p>`
    : `<table>${tableHead([
        { label: 'Escalation' },
        { label: 'Customer' },
        { label: 'Quote #' },
        { label: 'Validity' },
        { label: 'Resolved' },
      ])}<tbody>${resolvedRows(summary.resolvedInPeriod)}</tbody></table>`}

  <div style="margin-top:24px;border-top:1px solid #e5e7eb;padding-top:10px;color:#6a7181;font-size:9.5px;">
    Generated by ${esc(generatedBy)} &#183; ${esc(generatedAt)} &#183; ${esc(ESCALATION_REPORT_BRAND)} &#8212; internal use only.
  </div>
</body>
</html>`;
}