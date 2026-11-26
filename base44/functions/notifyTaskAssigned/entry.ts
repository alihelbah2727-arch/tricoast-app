import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { resolveAssigneeEmails, formatDateShort } from '../../shared/taskAssigneeEmail.ts';
import { sendEmailToEach } from '../../shared/sendEmailToEach.ts';

const APP_URL = 'https://tricoast-os.base44.app';

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    let body = {};
    try {
      body = await req.json();
    } catch {}
    const taskId = body.taskId;
    if (!taskId) return Response.json({ error: 'taskId required' }, { status: 400 });

    const svc = base44.asServiceRole;
    const task = await svc.entities.ScheduleTask.get(taskId);
    if (!task) return Response.json({ error: 'Task not found' }, { status: 404 });
    if (!task.assigned_contractor_name) {
      return Response.json({ sent: false, reason: 'no assignee' });
    }

    const { emails, subcontractor } = await resolveAssigneeEmails(svc, task.assigned_contractor_name);
    if (!emails.length) {
      return Response.json({
        sent: false,
        reason: 'no email on file for ' + task.assigned_contractor_name,
      });
    }

    let quote = null;
    if (task.quote_id) {
      try {
        quote = await svc.entities.Quote.get(task.quote_id);
      } catch {}
    }

    const jobLabel = quote ? quote.customer_name || 'Job' : 'Job';
    const jobLink = quote ? `${APP_URL}/quote/${quote.id}` : APP_URL;

    const rows = [
      ['Job', `${jobLabel}${quote?.quote_number ? ' (#' + quote.quote_number + ')' : ''}`],
      ['Task', task.name || task.trade || 'Task'],
      ['Trade', task.trade || '—'],
      ['Start', formatDateShort(task.start_date)],
      ['Due', formatDateShort(task.end_date)],
      ['Duration', (task.duration_days || 1) + ' day(s)'],
      ['Status', task.status || 'Not Started'],
    ];
    if (quote?.customer_address) rows.push(['Site', quote.customer_address]);
    if (quote?.renovation_type) rows.push(['Scope', quote.renovation_type]);

    const tableHtml = rows
      .filter((r) => r[1] !== undefined && r[1] !== null)
      .map(
        (r) =>
          `<tr><td style="padding:6px 12px;color:#64748b;font-weight:600;text-transform:uppercase;font-size:11px;white-space:nowrap">${r[0]}</td><td style="padding:6px 12px;color:#0f172a;font-size:14px">${r[1]}</td></tr>`
      )
      .join('');

    const subject = `New task assigned: ${task.name || task.trade} — ${jobLabel}`;
    const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;color:#0f172a">
      <div style="background:#E8632C;color:#fff;padding:16px 20px;border-radius:8px 8px 0 0">
        <h2 style="margin:0;font-size:18px;font-weight:700">You've been assigned a task</h2>
        <p style="margin:4px 0 0;font-size:13px;opacity:.95">${jobLabel}${quote?.quote_number ? ' · #' + quote.quote_number : ''}</p>
      </div>
      <div style="border:1px solid #e2e8f0;border-top:none;border-radius:0 0 8px 8px;overflow:hidden">
        <table style="width:100%;border-collapse:collapse">${tableHtml}</table>
      </div>
      <p style="margin:16px 0;color:#475569;font-size:13px">Assigned by <strong>${user.full_name || user.email}</strong>. Please review and confirm availability for the scheduled dates.</p>
      <a href="${jobLink}" style="display:inline-block;background:#0f172a;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:13px;font-weight:600">View Job</a>
      <p style="margin-top:18px;color:#94a3b8;font-size:11px">Sent from Tri Coast OS · Scheduling</p>
    </div>`;

    // One address per send — the email service refuses a combined recipient list.
    await sendEmailToEach(svc, { to: emails, subject, body: html });

    return Response.json({
      sent: true,
      recipients: emails,
      subcontractor: subcontractor?.name || null,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}