// TriCoast OS - Safe backup-alert delivery test.
//
// Confirms that the administrator backup-alert path can actually deliver mail, without
// sending a scary "backup failed" message. Resolves every admin user, sends one clearly
// labelled TEST email per recipient (SendEmail accepts a single address only), and writes
// a BackupAuditLog entry recording the outcome. Nothing about a real backup is implied or
// changed — this is a delivery probe only.
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { writeBackupAudit, resolveAdminEmails } from '../../shared/backupAutomation.ts';

const nowIso = () => new Date().toISOString();

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const recipients = await resolveAdminEmails(base44);
    if (!recipients.length) {
      await writeBackupAudit(base44, 'notification_test_skipped', {
        severity: 'warning',
        message: 'Backup alert delivery test skipped: no administrator email address is available',
        actor_email: user.email,
      });
      return Response.json({ ok: false, sent: false, reason: 'no_recipients' });
    }

    const testedAt = nowIso();
    let sent = 0;
    const failures: string[] = [];
    for (const recipient of recipients) {
      try {
        await base44.integrations.Core.SendEmail({
          to: recipient,
          subject: 'TEST — TriCoast OS backup alert delivery check (no action required)',
          body:
            '<p><strong>This is a test message.</strong> No backup has failed.</p>' +
            '<p>This message confirms that the TriCoast OS backup-alert delivery path can reach ' +
            'administrator mailboxes. It was triggered by an administrator running the final backup ' +
            'readiness and recovery validation audit.</p>' +
            '<p>Recipient: ' + recipient + '<br>Tested at: ' + testedAt + '</p>' +
            '<p style="color:#6a7181;font-size:12px;">Sent by the sendBackupTestNotification backend function. ' +
            'No production data was modified.</p>',
        });
        sent += 1;
      } catch (error: any) {
        failures.push(recipient + ': ' + String((error && error.message) || error));
      }
    }

    const ok = sent > 0;
    await writeBackupAudit(base44, ok ? 'notification_test_sent' : 'notification_test_failed', {
      severity: ok ? 'info' : 'error',
      message: ok
        ? 'Backup alert delivery test: test email sent to ' + sent + ' of ' + recipients.length + ' administrator(s)'
          + (failures.length ? ' (' + failures.length + ' failed)' : '')
        : 'Backup alert delivery test FAILED: could not send to any administrator: ' + failures.join('; '),
      detail: { recipients, sent, failures },
      actor_email: user.email,
    });

    return Response.json({ ok, sent, total: recipients.length, recipients, failures });
  } catch (error: any) {
    return Response.json({ error: String((error && error.message) || error) }, { status: 500 });
  }
}