import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

const DEFAULT_ORIGIN = 'https://tricoast-os.base44.app';

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function pageItems(result) {
  if (Array.isArray(result)) return result;
  if (result && Array.isArray(result.items)) return result.items;
  return [];
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function resolveItManagers(base44) {
  const svc = base44.asServiceRole.entities;
  let configured = [];
  try {
    const settingsPage = await svc.QASettings.list('-created_date', 1);
    const settings = pageItems(settingsPage)[0] || {};
    configured = (settings.it_manager_emails || []).map(normalizeEmail).filter(Boolean);
    if (configured.length) return { emails: Array.from(new Set(configured)), source: 'settings' };
  } catch (error) {
    // fall through to admins
  }
  try {
    const usersPage = await svc.User.list('-created_date', 500);
    const admins = pageItems(usersPage)
      .filter((row) => row.role === 'admin')
      .map((row) => normalizeEmail(row.email))
      .filter(Boolean);
    return { emails: Array.from(new Set(admins)), source: 'admins' };
  } catch (error) {
    return { emails: [], source: 'none' };
  }
}

/**
 * Alerts the right people about a QABug.
 *   kind 'critical' — a Critical bug was raised: alert the IT Managers.
 *   kind 'retest'   — the fix is ready: alert the reporter and the assigned tester.
 * Each alert also lands in the recipient's in-app notification bell.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    let body = {};
    try {
      body = await req.json();
    } catch (error) {
      body = {};
    }

    const bugId = body.bug_id || body.bugId;
    const kind = body.kind === 'retest' ? 'retest' : 'critical';
    if (!bugId) return Response.json({ error: 'bug_id required' }, { status: 400 });

    const svc = base44.asServiceRole.entities;
    let bug = null;
    try {
      bug = await svc.QABug.get(bugId);
    } catch (error) {
      bug = null;
    }
    if (!bug) return Response.json({ error: 'Bug not found' }, { status: 404 });

    let settings = {};
    try {
      settings = pageItems(await svc.QASettings.list('-created_date', 1))[0] || {};
    } catch (error) {
      settings = {};
    }

    const label = bug.bug_id ? '[' + bug.bug_id + '] ' : '';
    const now = new Date().toISOString();
    const actorEmail = normalizeEmail(user.email);
    const actorName = user.full_name || user.email || '';
    const origin = String(req.headers.get('X-Base44-App-Url') || DEFAULT_ORIGIN).replace(/\/+$/, '');
    const bugLink = origin + '/qa?bug=' + encodeURIComponent(bug.id);

    if (kind === 'critical') {
      if (settings.notify_critical === false) {
        return Response.json({ sent: false, reason: 'critical alerts are switched off in QA settings' });
      }
      if (bug.critical_alert_sent_at) {
        return Response.json({ sent: false, reason: 'already alerted', at: bug.critical_alert_sent_at });
      }
      const { emails, source } = await resolveItManagers(base44);
      const recipients = Array.from(new Set(emails.concat([normalizeEmail(bug.assigned_developer_email)]).filter(Boolean)));
      if (!recipients.length) {
        return Response.json({ sent: false, reason: 'no IT Manager recipients configured' });
      }

      const message = 'Critical QA bug raised: ' + label + (bug.title || 'Untitled') +
        (bug.module ? ' (' + bug.module + ')' : '') + ' — reported by ' + (bug.reported_by_name || bug.reported_by_email || 'a tester');

      await Promise.all(
        recipients.map((email) =>
          svc.Notification
            .create({ user_email: email, type: 'qa_bug', message })
            .catch(() => null)
        )
      );

      const rows = [
        ['Bug', label + (bug.title || 'Untitled')],
        ['Severity', bug.severity || 'Critical'],
        ['Status', bug.status || 'Open'],
        ['Module', bug.module || '—'],
        ['Page', bug.page_path || '—'],
        ['Environment', bug.environment || '—'],
        ['Release', bug.release || settings.release || '—'],
        ['App version', bug.app_version || settings.app_version || '—'],
        ['Reported by', (bug.reported_by_name || '') + (bug.reported_by_email ? ' <' + bug.reported_by_email + '>' : '')],
      ];
      const tableHtml = rows
        .map(
          (row) =>
            '<tr><td style="padding:6px 12px;color:#6a7181;font-weight:600;text-transform:uppercase;font-size:11px;white-space:nowrap">' +
            escapeHtml(row[0]) +
            '</td><td style="padding:6px 12px;color:#141d2e;font-size:14px">' +
            escapeHtml(row[1]) +
            '</td></tr>'
        )
        .join('');

      const html =
        '<div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;color:#141d2e;background:#f6f7f9;padding:24px">' +
        '<div style="background:#f35f20;color:#000;padding:16px 20px;border-radius:10px 10px 0 0">' +
        '<h2 style="margin:0;font-size:18px">Critical QA bug raised</h2>' +
        '<p style="margin:4px 0 0;font-size:13px">Tri Coast OS — QA module</p></div>' +
        '<div style="background:#ffffff;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 10px 10px;overflow:hidden">' +
        '<table style="width:100%;border-collapse:collapse">' + tableHtml + '</table></div>' +
        '<div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;margin-top:16px;padding:16px">' +
        '<p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#6a7181;text-transform:uppercase">Reproduction steps</p>' +
        '<p style="margin:0;font-size:13px;line-height:1.6;white-space:pre-wrap">' + escapeHtml(bug.reproduction_steps || bug.description || 'Not supplied') + '</p></div>' +
        '<p style="margin:18px 0 0;font-size:13px;color:#6a7181">Raised by ' + escapeHtml(actorName) + '.</p>' +
        '<a href="' + bugLink + '" style="display:inline-block;margin-top:12px;background:#f35f20;color:#000;text-decoration:none;padding:11px 22px;border-radius:10px;font-size:13px;font-weight:700">Open the QA Dashboard</a>' +
        '<p style="margin:18px 0 0;color:#6a7181;font-size:11px">Alerted from the ' + escapeHtml(source) + ' recipient list.</p></div>';

      await base44.asServiceRole.integrations.Core.SendEmail({
        to: recipients.join(','),
        subject: 'Critical QA bug ' + label + (bug.title || ''),
        body: html,
      });

      const activity = (bug.activity || []).concat([
        { at: now, by: actorEmail, by_name: actorName, action: 'Critical alert sent', detail: recipients.join(', ') },
      ]);

      await svc.QABug.update(bug.id, {
        critical_alert_sent_at: now,
        critical_alert_sent_to: recipients,
        activity,
      });

      return Response.json({ sent: true, kind, recipients, source });
    }

    if (settings.notify_retest === false) {
      return Response.json({ sent: false, reason: 'retest alerts are switched off in QA settings' });
    }

    const recipients = Array.from(
      new Set(
        [normalizeEmail(bug.assigned_tester_email), normalizeEmail(bug.reported_by_email), normalizeEmail(bug.assigned_developer_email)]
          .filter(Boolean)
      )
    );
    if (!recipients.length) {
      return Response.json({ sent: false, reason: 'no reporter or tester on this bug' });
    }

    const message = 'Ready for retest: ' + label + (bug.title || 'Untitled') +
      ' — the fix is in (release ' + (bug.release || settings.release || 'n/a') + ')';

    await Promise.all(
      recipients.map((email) =>
        svc.Notification
          .create({ user_email: email, type: 'qa_retest', message })
          .catch(() => null)
      )
    );

    const html =
      '<div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;color:#141d2e;background:#f6f7f9;padding:24px">' +
      '<div style="background:#f35f20;color:#000;padding:16px 20px;border-radius:10px 10px 0 0">' +
      '<h2 style="margin:0;font-size:18px">A fix is ready for retesting</h2>' +
      '<p style="margin:4px 0 0;font-size:13px">' + escapeHtml(label + (bug.title || 'Untitled')) + '</p></div>' +
      '<div style="background:#ffffff;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 10px 10px;padding:20px">' +
      '<p style="margin:0 0 14px;font-size:14px;line-height:1.6">' + escapeHtml(bug.resolution_notes || 'The bug has been moved to Ready for Retest.') + '</p>' +
      '<p style="margin:0;font-size:13px;color:#6a7181">Severity ' + escapeHtml(bug.severity || '—') +
      ' &middot; Module ' + escapeHtml(bug.module || '—') +
      ' &middot; Environment ' + escapeHtml(bug.environment || '—') + '</p>' +
      '<a href="' + bugLink + '" style="display:inline-block;margin-top:16px;background:#f35f20;color:#000;text-decoration:none;padding:11px 22px;border-radius:10px;font-size:13px;font-weight:700">Re-run the test</a></div>' +
      '<p style="margin:18px 0 0;color:#6a7181;font-size:11px">Sent from Tri Coast OS — QA module.</p></div>';

    await base44.asServiceRole.integrations.Core.SendEmail({
      to: recipients.join(','),
      subject: 'Ready for retest — ' + label + (bug.title || ''),
      body: html,
    });

    const activity = (bug.activity || []).concat([
      { at: now, by: actorEmail, by_name: actorName, action: 'Retest notification sent', detail: recipients.join(', ') },
    ]);

    await svc.QABug.update(bug.id, {
      last_retest_notified_at: now,
      retest_notify_count: (bug.retest_notify_count || 0) + 1,
      activity,
    });

    return Response.json({ sent: true, kind, recipients });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}