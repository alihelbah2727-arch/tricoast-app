import React from 'react';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { format } from 'date-fns';
import { formatCurrency } from '@/lib/quoteUtils';
import { formatSiteVisitWindow } from '@/components/quote/SiteVisitTimeWindowDialog';
import { formatPersonName } from '@/lib/displayName';

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&', '<': '<', '>': '>', '"': '"' }[c]));

const row = (label, value) => {
  if (value === null || value === undefined || value === '') return '';
  return `<tr><td style="padding:5px 16px 5px 0;color:#64748b;font-weight:600;white-space:nowrap;vertical-align:top">${esc(label)}</td><td style="padding:5px 0;vertical-align:top">${esc(value)}</td></tr>`;
};

const fmtDate = (d) => {
  if (!d) return '';
  try { return format(new Date(typeof d === 'string' && !d.includes('T') ? d + 'T12:00:00' : d), 'MMM d, yyyy'); } catch { return esc(d); }
};

const fmtDateTime = (d) => {
  if (!d) return '';
  try { return format(new Date(d), 'MMM d, yyyy h:mm a'); } catch { return esc(d); }
};

export function buildReportHtml({ lead, linkedCustomer, customerQuotes = [], activities = [], emailLogs = [] }) {
  const addressParts = [lead.address, [lead.city, lead.region].filter(Boolean).join(', '), lead.postal_code].filter(Boolean).join(' · ');
  const windowLabel = lead.site_visit_time_window
    ? formatSiteVisitWindow(lead.site_visit_time_window, lead.site_visit_start_time, lead.site_visit_end_time)
    : '';

  const quotesHtml = customerQuotes.length
    ? `<table style="width:100%;border-collapse:collapse;margin-top:6px">
        <thead><tr style="background:#f1f5f9;text-align:left;font-size:11px;color:#475569">
          <th style="padding:6px 10px">Quote #</th><th style="padding:6px 10px">Type</th><th style="padding:6px 10px">Status</th><th style="padding:6px 10px;text-align:right">Total</th><th style="padding:6px 10px">Sold Date</th>
        </tr></thead><tbody>
        ${customerQuotes.map((q, i) => `<tr style="border-bottom:1px solid #e2e8f0;font-size:12px;${i % 2 ? 'background:#fafbfc' : ''}">
          <td style="padding:6px 10px;font-family:monospace">${esc(q.quote_number)}</td>
          <td style="padding:6px 10px">${esc(q.renovation_type)}</td>
          <td style="padding:6px 10px">${esc(q.status)}</td>
          <td style="padding:6px 10px;text-align:right">${formatCurrency(q.total || 0)}</td>
          <td style="padding:6px 10px">${fmtDate(q.sold_date)}</td>
        </tr>`).join('')}
        </tbody></table>`
    : '<p style="font-size:12px;color:#94a3b8;margin:6px 0">No quotes created for this lead yet.</p>';

  const activitiesHtml = activities.length
    ? `<div style="margin-top:6px">${activities.slice(0, 30).map((a) => `<div style="padding:6px 0;border-bottom:1px solid #f1f5f9">
        <div style="font-size:12px;font-weight:600">${esc(a.title || a.type || 'Activity')}</div>
        <div style="font-size:11px;color:#64748b">${fmtDateTime(a.created_date)}${a.actor_name ? ' · ' + esc(a.actor_name) : ''}${a.notes ? '<br/>' + esc(a.notes) : ''}</div>
      </div>`).join('')}</div>`
    : '<p style="font-size:12px;color:#94a3b8;margin:6px 0">No activity recorded yet.</p>';

  const emailsHtml = emailLogs.length
    ? `<div style="margin-top:6px">${emailLogs.slice(0, 20).map((l) => `<div style="padding:6px 0;border-bottom:1px solid #f1f5f9">
        <div style="font-size:12px;font-weight:600">${esc(l.subject || '(No subject)')} <span style="font-size:10px;color:#94a3b8;font-weight:400">[${esc(l.type || 'general')}]</span></div>
        <div style="font-size:11px;color:#64748b">To: ${esc(l.recipients || l.recipient_email || '—')} · ${fmtDateTime(l.created_date)}${l.status === 'failed' ? ' · <span style="color:#dc2626">Failed</span>' : ''}</div>
      </div>`).join('')}</div>`
    : '<p style="font-size:12px;color:#94a3b8;margin:6px 0">No emails sent yet.</p>';

  const customerHtml = linkedCustomer ? `<table style="width:100%;border-collapse:collapse;font-size:12px">
    ${row('Name', linkedCustomer.name)}
    ${row('Email', linkedCustomer.email)}
    ${row('Phone', linkedCustomer.phone)}
    ${row('Address', linkedCustomer.address)}
    ${row('Region', linkedCustomer.region)}
    ${row('Assigned Rep', formatPersonName(linkedCustomer.assigned_to_name))}
  </table>` : '<p style="font-size:12px;color:#94a3b8;margin:6px 0">No customer record linked yet.</p>';

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Lead Report — ${esc(lead.customer_name)}</title>
  <style>
    @page { margin: 1.4cm; }
    body { font-family: Inter, Arial, sans-serif; color: #0f172a; font-size: 12px; line-height: 1.5; }
    h1 { font-size: 20px; margin: 0 0 2px; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: #475569; margin: 22px 0 6px; padding-bottom: 4px; border-bottom: 2px solid #e2e8f0; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
    .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; background: #f1f5f9; color: #334155; }
    .meta { color: #64748b; font-size: 11px; margin-top: 2px; }
    table.kv { font-size: 12px; }
    .footer { margin-top: 28px; padding-top: 8px; border-top: 1px solid #e2e8f0; font-size: 10px; color: #94a3b8; }
  </style></head><body>
  <div class="header">
    <div>
      <h1>${esc(lead.customer_name)}</h1>
      <div class="meta">${esc(lead.renovation_type || '')}${lead.source ? ' · ' + esc(lead.source) : ''}${lead.booking_id ? ' · Booking ID No. ' + esc(lead.booking_id) : ''}${lead.lead_number ? ' · Lead #' + esc(lead.lead_number) : ''}</div>
    </div>
    <div style="text-align:right">
      <span class="badge">${esc(lead.status)}</span>
      <div class="meta">Generated ${format(new Date(), 'MMM d, yyyy h:mm a')}</div>
    </div>
  </div>

  <h2>Contact & Lead Details</h2>
  <table class="kv" style="width:100%;border-collapse:collapse">
    ${row('Booking ID No.', lead.booking_id)}
    ${row('Email', lead.email)}
    ${row('Phone', lead.phone)}
    ${row('Address', addressParts)}
    ${row('Assigned Rep', lead.assigned_to_name ? `${formatPersonName(lead.assigned_to_name)} (${lead.assigned_to_email || ''})` : 'Unassigned')}
    ${row('Store', lead.store_number ? `${lead.store_number}${lead.store_name ? ' — ' + lead.store_name : ''}` : '')}
    ${row('District', lead.district)}
    ${row('Project Type', lead.project_type)}
    ${row('Lead Created', fmtDate(lead.created_date))}
    ${row('Date Lead Captured', fmtDate(lead.date_lead_captured))}
    ${row('Site Visit', lead.site_visit_date ? `${fmtDate(lead.site_visit_date)}${windowLabel ? ' (' + windowLabel + ')' : ''}` : 'Not scheduled')}
    ${row('Private Lead', lead.is_private ? 'Yes — uses TriCoast contract' : 'No')}
  </table>

  <h2>Job Access Info</h2>
  <table class="kv" style="width:100%;border-collapse:collapse">
    ${row('Buzz Code', lead.buzz_code)}
    ${row('Lockbox Code', lead.lockbox_code)}
    ${row('Concierge', lead.has_concierge ? `Yes${lead.concierge_info ? ' — ' + lead.concierge_info : ''}` : 'No')}
    ${row('Secondary Contact', lead.secondary_contact)}
    ${row('Parking Instructions', lead.parking_instructions)}
  </table>

  ${(lead.status === 'Sold' || lead.status === 'Lost' || lead.status === 'No Opportunity') ? `<h2>${lead.status === 'Sold' ? 'Reason for Win' : lead.status === 'No Opportunity' ? 'Reason — No Opportunity' : 'Reason for Loss'}</h2>
  <table class="kv" style="width:100%;border-collapse:collapse">
    ${row('Category', lead.closing_reason_category)}
    ${row('Notes', lead.closing_reason_notes)}
  </table>` : ''}

  ${lead.notes ? `<h2>Lead Notes</h2><p style="font-size:12px;white-space:pre-wrap;margin:6px 0">${esc(lead.notes)}</p>` : ''}

  <h2>Linked Customer</h2>${customerHtml}

  <h2>Quotes (${customerQuotes.length})</h2>${quotesHtml}

  <h2>Activity Log</h2>${activitiesHtml}

  <h2>Email History</h2>${emailsHtml}

  <div class="footer">Tri Coast OS — Lead report for ${esc(lead.customer_name)} · Generated ${format(new Date(), 'MMM d, yyyy h:mm a')}</div>
  </body></html>`;
}

export function printLeadReport({ lead, linkedCustomer, customerQuotes = [], activities = [], emailLogs = [] }) {
  const html = buildReportHtml({ lead, linkedCustomer, customerQuotes, activities, emailLogs });
  const w = window.open('', '_blank', 'width=900,height=700');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => { w.print(); }, 350);
}

export default function LeadPrintReport({ lead, linkedCustomer, customerQuotes = [], activities = [], emailLogs = [], disabled }) {
  const handlePrint = () => printLeadReport({ lead, linkedCustomer, customerQuotes, activities, emailLogs });

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={handlePrint}
      disabled={disabled}
      className="h-7 px-2 text-xs gap-1.5"
      title="Print lead report"
    >
      <Printer className="w-3.5 h-3.5" />
      Print Report
    </Button>
  );
}