import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';
import { sendEmailToEach } from '../../shared/sendEmailToEach.ts';

function formatVisitDate(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-CA', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

function escapeHtml(s) {
  return String(s ?? '').replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>');
}

function windowLabel(lead) {
  const w = lead.site_visit_time_window;
  if (!w) return '';
  if (w === 'custom' && lead.site_visit_start_time && lead.site_visit_end_time) {
    return `${lead.site_visit_start_time} – ${lead.site_visit_end_time}`;
  }
  const map = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening', all_day: 'All Day' };
  return map[w] || '';
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { lead_id, old_site_visit_date, updated_by_email } = body;
    if (!lead_id) return Response.json({ error: 'Missing lead_id' }, { status: 400 });

    const lead = await base44.asServiceRole.entities.Lead.get(lead_id);
    if (!lead) return Response.json({ error: 'Lead not found' }, { status: 404 });

    const newDate = lead.site_visit_date;
    if (!newDate) {
      return Response.json({ success: true, message: 'No site visit date set — skipping notification.', notified: 0, skipped: true });
    }

    const repEmail = lead.assigned_to_email;
    const repName = lead.assigned_to_name || repEmail || 'the consultant';
    const newDateDisplay = formatVisitDate(newDate);
    const oldDateDisplay = old_site_visit_date ? formatVisitDate(old_site_visit_date) : null;
    const winLabel = windowLabel(lead);
    const isUpdate = !!oldDateDisplay;
    const updater = updated_by_email || 'A team member';

    const ccEmails = await getNotificationCCEmails(base44);
    const ccList = ccEmails.filter((e) => e && e !== repEmail);

    // 1. Email the assigned consultant (+ managers on CC).
    let emailed = 0;
    if (repEmail) {
      const subject = isUpdate
        ? `Site visit updated for ${lead.customer_name || 'your lead'} — ${newDateDisplay}`
        : `Site visit scheduled for ${lead.customer_name || 'your lead'} — ${newDateDisplay}`;
      const rows = [
        ['Customer', escapeHtml(lead.customer_name || '—')],
        ['Lead #', escapeHtml(lead.lead_number || lead_id)],
        ['Site visit date', `<strong>${escapeHtml(newDateDisplay)}</strong>${isUpdate ? ` <span style="color:#94a3b8">(was ${escapeHtml(oldDateDisplay)})</span>` : ''}`],
      ];
      if (winLabel) rows.push(['Time window', escapeHtml(winLabel)]);
      if (lead.address) rows.push(['Address', escapeHtml(lead.address)]);
      if (lead.phone || lead.email) rows.push(['Contact', escapeHtml([lead.phone, lead.email].filter(Boolean).join(' · '))]);
      const tableRows = rows.map(
        ([k, v]) => `<tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;width:40%;">${escapeHtml(k)}</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${v}</td></tr>`
      ).join('');
      const emailBody = `
      <div style="font-family:Arial,sans-serif;max-width:650px;margin:0 auto;color:#1a1a1a;">
        <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
          <h2 style="color:white;margin:0;font-size:18px;">${isUpdate ? '📅 Site Visit Date Updated' : '📅 Site Visit Scheduled'}</h2>
          <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Tri Coast Renovations — automated lead notification</p>
        </div>
        <div style="background:#fff8ed;padding:14px 28px;border-bottom:2px solid #f97316;">
          <p style="margin:0;font-size:14px;color:#b45309;">
            Hi ${escapeHtml(repName.split(' ')[0] || repName)},
            <br/><strong>${escapeHtml(updater)}</strong> ${isUpdate ? 'updated the site visit date for your lead' : 'scheduled a site visit for your lead'}.
            Please reach out to the customer to confirm and prepare accordingly.
          </p>
        </div>
        <div style="background:white;padding:20px 28px;">
          <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;font-size:13px;">${tableRows}</table>
          <p style="margin:16px 0 0;font-size:12px;color:#64748b;">Open the lead in Tri Coast OS to view full details and update your notes.</p>
        </div>
        <div style="background:#f8f9fa;padding:14px 28px;border-radius:0 0 8px 8px;border-top:1px solid #e5e7eb;font-size:11px;color:#999;text-align:center;">
          Tri Coast Renovations • Automated Site Visit Notification
        </div>
      </div>`;
      try {
        await base44.asServiceRole.integrations.Core.SendEmail({
          from_name: 'Tri Coast Renovations',
          to: repEmail,
          cc: ccList.length ? ccList.join(',') : undefined,
          subject,
          body: emailBody,
        });
        emailed = 1;
      } catch (emailErr) {
        console.warn('notifySiteVisit SendEmail failed:', emailErr?.message || emailErr);
      }
    } else {
      // No rep assigned — still notify managers on CC so nothing slips through.
      if (ccList.length) {
        const subject = `Site visit ${isUpdate ? 'updated' : 'scheduled'} (unassigned lead) — ${lead.customer_name || lead_id} — ${newDateDisplay}`;
        try {
          // One address per send — the email service refuses a combined recipient list.
          await sendEmailToEach(base44.asServiceRole, {
            from_name: 'Tri Coast Renovations',
            to: ccList,
            subject,
            body: `<p>${escapeHtml(updater)} ${isUpdate ? 'updated' : 'added'} a site visit date (<strong>${escapeHtml(newDateDisplay)}</strong>) for the lead <strong>${escapeHtml(lead.customer_name || '—')}</strong>, but no sales rep is assigned yet. Please assign a rep so they are notified.</p>`,
          });
          emailed = ccList.length;
        } catch (emailErr) {
          console.warn('notifySiteVisit CC SendEmail failed:', emailErr?.message || emailErr);
        }
      }
    }

    const titlePrefix = isUpdate ? 'Site visit updated' : 'Site visit scheduled';
    const noteBody = `Automated alert: ${updater} ${isUpdate ? `changed the site visit date from ${oldDateDisplay} to ${newDateDisplay}` : `scheduled a site visit for ${newDateDisplay}`}${winLabel ? ` (${winLabel})` : ''}. ${repEmail ? `Consultant ${repName} notified.` : 'No consultant assigned — managers alerted.'}`;
    try {
      await base44.asServiceRole.entities.LeadActivity.create({
        lead_id,
        type: 'note',
        title: `${titlePrefix}: ${newDateDisplay}${winLabel ? ' (' + winLabel + ')' : ''}`,
        notes: noteBody,
        actor_email: 'system',
        actor_name: 'Tri Coast OS (auto)',
      });
    } catch (logErr) {
      console.warn('notifySiteVisit LeadActivity create failed:', logErr?.message || logErr);
    }

    return Response.json({
      success: true,
      message: `Site visit notification sent (${newDateDisplay}) — ${emailed} recipient(s).`,
      notified: emailed,
    });
  } catch (error) {
    console.error('notifySiteVisit error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}