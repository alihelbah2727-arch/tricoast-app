import { createClientFromRequest } from 'npm:@base44/sdk@0.8.43';
import { getTriCoastLogoImg } from '../../shared/triCoastLogo.ts';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function esc(v: any): string {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function prettyTime(t: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec((t || '').trim());
  if (!m) return (t || '').trim();
  let h = parseInt(m[1], 10);
  const minutes = m[2];
  const suffix = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${minutes} ${suffix}`;
}

function longDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-CA', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
}

function inviteHtml(meeting: any): string {
  const timeRange = [prettyTime(meeting.start_time), prettyTime(meeting.end_time)]
    .filter(Boolean).join(' – ');
  const rows = [
    ['Meeting', meeting.title],
    ['Date', longDate(meeting.meeting_date)],
    ['Time', timeRange || 'To be confirmed'],
    ['Organizer', meeting.organizer_name || meeting.organizer_email],
  ].filter(([, v]) => !!v);

  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:15px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
  <div style="margin-bottom:24px;padding-bottom:16px;border-bottom:3px solid #F26522;">
    ${getTriCoastLogoImg('max-width:180px;height:auto;display:block;')}
    <div style="font-size:11px;color:#F26522;font-weight:700;margin-top:6px;">The Home Depot's Trusted National Renovator</div>
    <div style="font-size:11px;color:#555;">1-888-510-RENO (7366)</div>
  </div>

  <p>You're invited to a virtual meeting.</p>

  <table style="border-collapse: collapse; width: 100%; max-width: 600px; margin-top: 12px;">
    ${rows.map(([k, v]) => `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold; width: 140px;">${esc(k)}</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(v)}</td></tr>`).join('')}
  </table>

  ${meeting.description ? `<p style="margin-top:16px;white-space:pre-wrap;">${esc(meeting.description)}</p>` : ''}

  <p style="margin-top: 20px;">
    <a href="${esc(meeting.meeting_link)}" style="display: inline-block; padding: 12px 22px; background-color: #ea580c; color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: bold;">Join video meeting →</a>
  </p>

  <p style="margin-top: 16px; font-size: 13px; color: #555;">
    Or open this link in your browser:<br/>
    <a href="${esc(meeting.meeting_link)}" style="color:#ea580c; word-break: break-all;">${esc(meeting.meeting_link)}</a>
  </p>
  <p style="font-size: 13px; color: #555;">No app or download needed — the meeting opens in your browser.</p>
  <p style="margin-top: 24px; font-size: 12px; color: #888;">Sent from Tri Coast OS on behalf of ${esc(meeting.organizer_name || meeting.organizer_email)}.</p>
</body>
</html>`;
}

async function sendInvite(apiKey: string, to: string, meeting: any): Promise<{ email: string; status: string; error?: string }> {
  const replyTo = (meeting.organizer_email || '').trim();
  const payload: Record<string, any> = {
    from: 'Tri Coast OS <noreply@tricoast-os.com>',
    to,
    subject: `Meeting invite: ${meeting.title} — ${longDate(meeting.meeting_date)}`,
    html: inviteHtml(meeting),
  };
  if (EMAIL_RE.test(replyTo)) payload.reply_to = replyTo;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const detail = await res.text();
      return { email: to, status: 'failed', error: detail.slice(0, 200) };
    }
    return { email: to, status: 'sent' };
  } catch (e) {
    return { email: to, status: 'failed', error: (e as Error).message };
  }
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const title = String(body.title || '').trim();
    const meetingDate = String(body.meeting_date || '').slice(0, 10);
    const startTime = String(body.start_time || '').trim();
    const endTime = String(body.end_time || '').trim();
    const description = String(body.description || '').trim();
    const rawInvitees = Array.isArray(body.invitee_emails) ? body.invitee_emails : [];

    if (!title) return Response.json({ error: 'Meeting title is required' }, { status: 400 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(meetingDate)) {
      return Response.json({ error: 'A valid meeting date is required' }, { status: 400 });
    }

    const organizerEmail = (user.email || '').trim().toLowerCase();
    const invitees = Array.from(new Set(
      rawInvitees
        .map((e: any) => String(e || '').trim().toLowerCase())
        .filter((e: string) => EMAIL_RE.test(e) && e !== organizerEmail),
    ));

    const room = `TriCoast-${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;

    const meeting = await base44.entities.CalendarMeeting.create({
      title,
      description,
      meeting_date: meetingDate,
      start_time: startTime,
      end_time: endTime,
      meeting_link: `https://meet.jit.si/${room}`,
      meeting_provider: 'Jitsi Meet',
      organizer_email: user.email || '',
      organizer_name: user.full_name || user.email || '',
      invitee_emails: invitees,
      invite_status: invitees.length ? 'Pending' : 'Sent',
    });

    if (!invitees.length) {
      return Response.json({ meeting, delivery: [] });
    }

    const apiKey = Deno.env.get('RESEND_API_KEY');
    if (!apiKey) {
      const failed = await base44.entities.CalendarMeeting.update(meeting.id, {
        invite_status: 'Failed',
        invite_error: 'Email service is not configured (RESEND_API_KEY missing).',
      }).catch(() => meeting);
      return Response.json({ meeting: failed, delivery: [], error: 'Email service is not configured' });
    }

    // Resend throttles to 10 requests per second. Firing several sends in parallel
    // blows through that limit, so invitations go out one at a time, paced just
    // under the limit, with one retry for anything the provider rate-limited.
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const delivery: { email: string; status: string; error?: string }[] = [];
    for (const to of invitees) {
      let result = await sendInvite(apiKey, to, meeting);
      if (result.status === 'failed' && /rate.?limit|too many request/i.test(result.error || '')) {
        await wait(1500);
        result = await sendInvite(apiKey, to, meeting);
      }
      delivery.push(result);
      await wait(150);
    }

    const sentCount = delivery.filter((d) => d.status === 'sent').length;
    const failedCount = delivery.length - sentCount;
    const status = failedCount === 0 ? 'Sent' : sentCount > 0 ? 'Partial' : 'Failed';
    const errors = delivery.filter((d) => d.status === 'failed').map((d) => `${d.email}: ${d.error || 'failed'}`).join('; ');

    const updated = await base44.entities.CalendarMeeting.update(meeting.id, {
      invite_status: status,
      invite_sent_at: new Date().toISOString(),
      invite_error: errors ? errors.slice(0, 500) : '',
    }).catch(() => meeting);

    try {
      await base44.entities.EmailLog.create({
        type: 'general',
        recipient_email: invitees.join(', ').slice(0, 500),
        recipients: invitees.join(', ').slice(0, 500),
        subject: `Meeting invite: ${title}`,
        sent_by_email: user.email || 'system',
        status: failedCount === 0 ? 'success' : sentCount > 0 ? 'partial' : 'failed',
        details: `virtual_meeting_invite|meeting_id=${meeting.id}|sent=${sentCount}|failed=${failedCount}`,
        error_details: errors ? errors.slice(0, 400) : undefined,
      });
    } catch (_) {
      // logging is best-effort
    }

    return Response.json({ meeting: updated, delivery });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
});