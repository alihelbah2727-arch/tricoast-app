import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { resolveAssigneeEmails, formatDateShort, dateStr } from '../../shared/taskAssigneeEmail.ts';
import { sendEmailToEach } from '../../shared/sendEmailToEach.ts';

const APP_URL = 'https://tricoast-os.base44.app';

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);

    // Allow scheduled-workflow invocations (no user) and admin/scheduling direct calls.
    let isAuthed = false;
    try {
      isAuthed = await base44.auth.isAuthenticated();
    } catch {}
    if (isAuthed) {
      const u = await base44.auth.me();
      const allowed = ['admin', 'scheduling', 'data_admin', 'project_manager'];
      if (!allowed.includes(u?.role)) {
        return Response.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    let body = {};
    try {
      body = await req.json();
    } catch {}
    const windowDays = Number(body.windowDays || 2);

    const svc = base44.asServiceRole;
    const tasks = await svc.entities.ScheduleTask.filter(
      { status: { $ne: 'Completed' } },
      'end_date',
      1000
    );

    const today = dateStr(0);
    const maxDate = dateStr(windowDays);

    const due = tasks.filter((t) => {
      if (!t.assigned_contractor_name || !t.end_date) return false;
      const e = String(t.end_date).slice(0, 10);
      if (e < today || e > maxDate) return false;
      const last = t.due_reminder_end_date ? String(t.due_reminder_end_date).slice(0, 10) : null;
      return last !== e;
    });

    if (!due.length) return Response.json({ sent: 0, candidates: 0 });

    // Group by assignee + quote so each job gets one accurate summary email.
    const groups = {};
    const quoteCache = {};
    for (const t of due) {
      const key = `${t.assigned_contractor_name}||${t.quote_id || ''}`;
      if (!groups[key]) groups[key] = [];
      groups[key].push(t);
    }

    let sentCount = 0;
    const toUpdate = [];

    for (const [, taskList] of Object.entries(groups)) {
      const assignee = taskList[0].assigned_contractor_name;
      const qid = taskList[0].quote_id;
      let quote = quoteCache[qid];
      if (qid && !quote) {
        try {
          quote = await svc.entities.Quote.get(qid);
        } catch {}
        quoteCache[qid] = quote;
      }

      const { emails } = await resolveAssigneeEmails(svc, assignee);
      if (!emails.length) continue; // leave unmarked so it can send later if an email is added

      const rows = taskList
        .map((t) => {
          const end = new Date(String(t.end_date).slice(0, 10) + 'T00:00:00');
          const now = new Date(today + 'T00:00:00');
          const daysAway = Math.round((end - now) / 86400000);
          const when = daysAway <= 0 ? 'Today' : daysAway === 1 ? 'Tomorrow' : `In ${daysAway} days`;
          return `<tr>
            <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0">
              <div style="font-weight:600;color:#0f172a;font-size:13px">${t.name || t.trade || 'Task'}</div>
              <div style="color:#64748b;font-size:12px">${t.trade || '—'} · ${formatDateShort(t.start_date)} → ${formatDateShort(t.end_date)}</div>
            </td>
            <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;text-align:right;white-space:nowrap">
              <span style="background:#fef3c7;color:#b45309;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:600">${when}</span>
            </td>
          </tr>`;
        })
        .join('');

      const jobLabel = quote ? quote.customer_name || 'Job' : 'Job';
      const jobLink = quote ? `${APP_URL}/quote/${quote.id}` : APP_URL;
      const subject = `Task reminder: ${taskList.length} task${taskList.length > 1 ? 's' : ''} due within ${windowDays} days — ${jobLabel}`;
      const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a">
        <div style="background:#E8632C;color:#fff;padding:16px 20px;border-radius:8px 8px 0 0">
          <h2 style="margin:0;font-size:18px;font-weight:700">Upcoming task reminder</h2>
          <p style="margin:4px 0 0;font-size:13px;opacity:.95">${jobLabel}${quote?.quote_number ? ' · #' + quote.quote_number : ''}</p>
        </div>
        <div style="border:1px solid #e2e8f0;border-top:none;border-radius:0 0 8px 8px;overflow:hidden">
          <table style="width:100%;border-collapse:collapse">${rows}</table>
        </div>
        <p style="margin:14px 0;color:#475569;font-size:13px">Please confirm you're on track for the dates above.</p>
        <a href="${jobLink}" style="display:inline-block;background:#0f172a;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:13px;font-weight:600">View Job</a>
        <p style="margin-top:18px;color:#94a3b8;font-size:11px">Sent from Tri Coast OS · Scheduling</p>
      </div>`;

      try {
        // One address per send — the email service refuses a combined recipient list.
        await sendEmailToEach(svc, { to: emails, subject, body: html });
        sentCount++;
        taskList.forEach((t) =>
          toUpdate.push({ id: t.id, due_reminder_end_date: String(t.end_date).slice(0, 10) })
        );
      } catch {}
    }

    if (toUpdate.length) {
      try {
        await svc.entities.ScheduleTask.bulkUpdate(toUpdate);
      } catch {}
    }

    return Response.json({ sent: sentCount, candidates: due.length, updated: toUpdate.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}