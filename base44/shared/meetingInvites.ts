// Shared virtual-meeting email: one template for the first invitation and the
// "meeting moved" notice, plus the paced Resend delivery both senders use.
import { getTriCoastLogoImg } from './triCoastLogo.ts';
import { rsvpLinks } from './meetingRsvp.ts';

export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function esc(v: any): string {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function prettyTime(t: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec((t || '').trim());
  if (!m) return (t || '').trim();
  let h = parseInt(m[1], 10);
  const minutes = m[2];
  const suffix = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${minutes} ${suffix}`;
}

export function longDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-CA', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
}

export function inviteSubject(meeting: any, previousDate?: string): string {
  const when = longDate(meeting.meeting_date);
  return previousDate
    ? `Meeting moved: ${meeting.title} — now ${when}`
    : `Meeting invite: ${meeting.title} — ${when}`;
}

// Accept / Decline actions. The link carries the invitee's own token, so a
// response always lands on the right attendee and nobody else can answer for them.
function rsvpBlock(token?: string): string {
  if (!token) return '';
  const { accept, decline } = rsvpLinks(token);
  return `
  <div style="margin-top: 24px; padding-top: 18px; border-top: 1px solid #e5e7eb;">
    <p style="font-size:15px;font-weight:bold;margin:0;">Will you attend?</p>
    <p style="margin:4px 0 0;font-size:13px;color:#555;">Let the organizer know whether you can make it.</p>
    <p style="margin:14px 0 0;">
      <a href="${esc(accept)}" style="display:inline-block;padding:12px 26px;background-color:#16a34a;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold;">Accept</a>
      <a href="${esc(decline)}" style="display:inline-block;margin-left:10px;padding:11px 24px;background-color:#ffffff;color:#b91c1c;border:1px solid #fca5a5;text-decoration:none;border-radius:6px;font-weight:bold;">Decline</a>
    </p>
  </div>`;
}

export function inviteHtml(meeting: any, previousDate?: string, rsvpToken?: string): string {
  const timeRange = [prettyTime(meeting.start_time), prettyTime(meeting.end_time)]
    .filter(Boolean).join(' – ');
  const cells = (k: string, v: any, style = '') => `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold; width: 140px;">${esc(k)}</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;${style}">${esc(v)}</td></tr>`;

  const rows = [
    previousDate ? cells('Previous date', longDate(previousDate), 'text-decoration: line-through; color: #888;') : '',
    cells('Meeting', meeting.title),
    cells(previousDate ? 'New date' : 'Date', longDate(meeting.meeting_date), previousDate ? 'font-weight: bold; color: #ea580c;' : ''),
    timeRange ? cells('Time', timeRange) : '',
    cells('Organizer', meeting.organizer_name || meeting.organizer_email || ''),
  ].join('');

  // A plain event has no video link, so its invitation is a meeting notice
  // instead of a "join the video call" email.
  const isVirtual = !!String(meeting.meeting_link || '').trim();
  const headline = previousDate
    ? 'This meeting has been moved'
    : isVirtual ? "You're invited to a virtual meeting" : "You're invited to a meeting";
  const subline = previousDate
    ? (isVirtual
      ? 'The date below has changed. Your video link is the same — there is no new link to save.'
      : 'The date below has changed.')
    : 'The details are below.';
  const joinBlock = isVirtual ? `
  <p style="margin-top: 20px;">
    <a href="${esc(meeting.meeting_link)}" style="display: inline-block; padding: 12px 22px; background-color: #ea580c; color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: bold;">Join video meeting →</a>
  </p>` : '';
  const linkBlock = isVirtual ? `
  <p style="margin-top: 16px; font-size: 13px; color: #555;">
    Or open this link in your browser:<br/>
    <a href="${esc(meeting.meeting_link)}" style="color:#ea580c; word-break: break-all;">${esc(meeting.meeting_link)}</a>
  </p>
  <p style="font-size: 13px; color: #555;">No app or download needed — the meeting opens in your browser.</p>` : '';

  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:15px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
  <div style="margin-bottom:24px;padding-bottom:16px;border-bottom:3px solid #F26522;">
    ${getTriCoastLogoImg('max-width:180px;height:auto;display:block;')}
    <div style="font-size:11px;color:#F26522;font-weight:700;margin-top:6px;">The Home Depot's Trusted National Renovator</div>
    <div style="font-size:11px;color:#555;">1-888-510-RENO (7366)</div>
  </div>

  <p style="font-size:16px;font-weight:bold;margin:0 0 6px;">${esc(headline)}</p>
  <p style="margin:0;">${esc(subline)}</p>

  <table style="border-collapse: collapse; width: 100%; max-width: 600px; margin-top: 12px;">
    ${rows}
  </table>

  ${meeting.description ? `<p style="margin-top:16px;white-space:pre-wrap;">${esc(meeting.description)}</p>` : ''}

  ${joinBlock}
${rsvpBlock(rsvpToken)}
  ${linkBlock}
  <p style="margin-top: 24px; font-size: 12px; color: #888;">Sent from Tri Coast OS on behalf of ${esc(meeting.organizer_name || meeting.organizer_email)}.</p>
</body>
</html>`;
}

// ── Reminder email (15 minutes before the meeting) ──────────────────────────

export type ReminderWindow = '15m';

export function reminderLead(window: ReminderWindow): string {
  return window === '15m' ? 'in 15 minutes' : 'soon';
}

export function reminderSubject(meeting: any, window: ReminderWindow): string {
  return `Reminder: ${meeting.title} starts ${reminderLead(window)}`;
}

export function reminderHtml(meeting: any, window: ReminderWindow): string {
  const timeRange = [prettyTime(meeting.start_time), prettyTime(meeting.end_time)]
    .filter(Boolean).join(' – ');
  const cells = (k: string, v: any) => `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold; width: 140px;">${esc(k)}</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(v)}</td></tr>`;

  const rows = [
    cells('Meeting', meeting.title),
    cells('Date', longDate(meeting.meeting_date)),
    timeRange ? cells('Time', timeRange) : '',
    cells('Organizer', meeting.organizer_name || meeting.organizer_email || ''),
  ].join('');
  const isVirtual = !!String(meeting.meeting_link || '').trim();

  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:15px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
  <div style="margin-bottom:24px;padding-bottom:16px;border-bottom:3px solid #F26522;">
    ${getTriCoastLogoImg('max-width:180px;height:auto;display:block;')}
    <div style="font-size:11px;color:#F26522;font-weight:700;margin-top:6px;">The Home Depot's Trusted National Renovator</div>
    <div style="font-size:11px;color:#555;">1-888-510-RENO (7366)</div>
  </div>

  <p style="font-size:16px;font-weight:bold;margin:0 0 6px;">Your meeting starts ${esc(reminderLead(window))}</p>
  <p style="margin:0;">${isVirtual ? 'Here are the details and your video link.' : 'Here are the details.'}</p>

  <table style="border-collapse: collapse; width: 100%; max-width: 600px; margin-top: 12px;">
    ${rows}
  </table>

  ${isVirtual ? `<p style="margin-top: 20px;">
    <a href="${esc(meeting.meeting_link)}" style="display: inline-block; padding: 12px 22px; background-color: #ea580c; color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: bold;">Join video meeting →</a>
  </p>

  <p style="margin-top: 16px; font-size: 13px; color: #555;">
    Or open this link in your browser:<br/>
    <a href="${esc(meeting.meeting_link)}" style="color:#ea580c; word-break: break-all;">${esc(meeting.meeting_link)}</a>
  </p>
  <p style="font-size: 13px; color: #555;">No app or download needed — the meeting opens in your browser.</p>` : ''}
  <p style="margin-top: 24px; font-size: 12px; color: #888;">Sent from Tri Coast OS on behalf of ${esc(meeting.organizer_name || meeting.organizer_email)}.</p>
</body>
</html>`;
}

export type DeliveryResult = { email: string; status: string; error?: string };

function meetingPayload(to: string, meeting: any, previousDate?: string, rsvpToken?: string): Record<string, any> {
  return {
    to,
    subject: inviteSubject(meeting, previousDate),
    html: inviteHtml(meeting, previousDate, rsvpToken),
    replyTo: meeting.organizer_email || '',
  };
}

function reminderPayload(to: string, meeting: any, window: ReminderWindow): Record<string, any> {
  return {
    to,
    subject: reminderSubject(meeting, window),
    html: reminderHtml(meeting, window),
    replyTo: meeting.organizer_email || '',
  };
}

// One Resend POST for an already-built message.
async function postEmail(
  apiKey: string,
  message: { to: string; subject: string; html: string; replyTo?: string },
): Promise<DeliveryResult> {
  const payload: Record<string, any> = {
    from: 'Tri Coast OS <noreply@tricoast-os.com>',
    to: message.to,
    subject: message.subject,
    html: message.html,
  };
  const replyTo = (message.replyTo || '').trim();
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
      return { email: message.to, status: 'failed', error: detail.slice(0, 200) };
    }
    return { email: message.to, status: 'sent' };
  } catch (e) {
    return { email: message.to, status: 'failed', error: (e as Error).message };
  }
}

export async function sendMeetingEmail(
  apiKey: string,
  to: string,
  meeting: any,
  previousDate?: string,
  rsvpToken?: string,
): Promise<DeliveryResult> {
  const { to: _to, subject, html, replyTo } = meetingPayload(to, meeting, previousDate, rsvpToken);
  return postEmail(apiKey, { to, subject, html, replyTo });
}

// Resend throttles to 10 requests per second. Firing several sends in parallel
// blows through that limit, so emails go out one at a time, paced just under the
// limit, with one retry for anything the provider rate-limited.
async function deliverPaced(
  apiKey: string,
  recipients: string[],
  build: (to: string) => { to: string; subject: string; html: string; replyTo?: string },
): Promise<DeliveryResult[]> {
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const delivery: DeliveryResult[] = [];
  for (const to of recipients) {
    let result = await postEmail(apiKey, build(to));
    if (result.status === 'failed' && /rate.?limit|too many request/i.test(result.error || '')) {
      await wait(1500);
      result = await postEmail(apiKey, build(to));
    }
    delivery.push(result);
    await wait(150);
  }
  return delivery;
}

export async function deliverMeetingEmails(
  apiKey: string,
  recipients: string[],
  meeting: any,
  previousDate?: string,
  rsvpTokens?: Record<string, string>,
): Promise<DeliveryResult[]> {
  return deliverPaced(apiKey, recipients, (to) => meetingPayload(to, meeting, previousDate, rsvpTokens?.[to.toLowerCase()]));
}

export async function deliverReminderEmails(
  apiKey: string,
  recipients: string[],
  meeting: any,
  window: ReminderWindow,
): Promise<DeliveryResult[]> {
  return deliverPaced(apiKey, recipients, (to) => reminderPayload(to, meeting, window));
}

// ── Cancellation email (the meeting was deleted) ─────────────────────────────

export function cancelSubject(meeting: any): string {
  return `Cancelled: ${meeting.title} — ${longDate(meeting.meeting_date)}`;
}

export function cancelHtml(meeting: any, reason?: string): string {
  const timeRange = [prettyTime(meeting.start_time), prettyTime(meeting.end_time)]
    .filter(Boolean).join(' – ');
  const cells = (k: string, v: any) => `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold; width: 140px;">${esc(k)}</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(v)}</td></tr>`;

  const rows = [
    cells('Meeting', meeting.title),
    cells('Was scheduled for', longDate(meeting.meeting_date)),
    timeRange ? cells('Time', timeRange) : '',
    cells('Organizer', meeting.organizer_name || meeting.organizer_email || ''),
  ].join('');

  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:15px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
  <div style="margin-bottom:24px;padding-bottom:16px;border-bottom:3px solid #F26522;">
    ${getTriCoastLogoImg('max-width:180px;height:auto;display:block;')}
    <div style="font-size:11px;color:#F26522;font-weight:700;margin-top:6px;">The Home Depot's Trusted National Renovator</div>
    <div style="font-size:11px;color:#555;">1-888-510-RENO (7366)</div>
  </div>

  <p style="font-size:16px;font-weight:bold;margin:0 0 6px;">This meeting has been cancelled</p>
  <p style="margin:0;">The organizer has cancelled the meeting below. No action is needed on your part, and the video link is no longer active.</p>

  <table style="border-collapse: collapse; width: 100%; max-width: 600px; margin-top: 12px;">
    ${rows}
  </table>

  ${reason ? `<p style="margin-top:16px;white-space:pre-wrap;"><strong>Reason:</strong> ${esc(reason)}</p>` : ''}

  <p style="margin-top: 24px; font-size: 12px; color: #888;">Sent from Tri Coast OS on behalf of ${esc(meeting.organizer_name || meeting.organizer_email)}.</p>
</body>
</html>`;
}

function cancellationPayload(to: string, meeting: any, reason?: string): Record<string, any> {
  return {
    to,
    subject: cancelSubject(meeting),
    html: cancelHtml(meeting, reason),
    replyTo: meeting.organizer_email || '',
  };
}

export async function deliverCancellationEmails(
  apiKey: string,
  recipients: string[],
  meeting: any,
  reason?: string,
): Promise<DeliveryResult[]> {
  return deliverPaced(apiKey, recipients, (to) => cancellationPayload(to, meeting, reason));
}

// ── Series cancellation (every remaining occurrence was called off) ──────────
// One email per invitee listing all the cancelled dates, instead of one email
// per occurrence.

export function seriesCancelSubject(meetings: any[]): string {
  const title = meetings[0]?.title || 'Meeting series';
  const n = meetings.length;
  return `Cancelled: ${title} — ${n} upcoming ${n === 1 ? 'meeting' : 'meetings'}`;
}

export function seriesCancelHtml(meetings: any[], reason?: string): string {
  const first = meetings[0] || {};
  const timeRange = [prettyTime(first.start_time), prettyTime(first.end_time)]
    .filter(Boolean).join(' – ');
  const dates = meetings
    .map((m) => `<li style="margin-bottom:4px;">${esc(longDate(m.meeting_date))}</li>`)
    .join('');

  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:15px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
  <div style="margin-bottom:24px;padding-bottom:16px;border-bottom:3px solid #F26522;">
    ${getTriCoastLogoImg('max-width:180px;height:auto;display:block;')}
    <div style="font-size:11px;color:#F26522;font-weight:700;margin-top:6px;">The Home Depot's Trusted National Renovator</div>
    <div style="font-size:11px;color:#555;">1-888-510-RENO (7366)</div>
  </div>

  <p style="font-size:16px;font-weight:bold;margin:0 0 6px;">This meeting series has been cancelled</p>
  <p style="margin:0;">${esc(first.title)} no longer has any upcoming meetings. No action is needed on your part, and the video links are no longer active.</p>

  <p style="margin:16px 0 4px;font-weight:bold;">Cancelled dates</p>
  <ul style="margin:0;padding-left:20px;">${dates}</ul>
  ${timeRange ? `<p style="margin:10px 0 0;font-size:13px;color:#555;">Scheduled time was ${esc(timeRange)}.</p>` : ''}

  ${reason ? `<p style="margin-top:16px;white-space:pre-wrap;"><strong>Reason:</strong> ${esc(reason)}</p>` : ''}

  <p style="margin-top: 24px; font-size: 12px; color: #888;">Sent from Tri Coast OS on behalf of ${esc(first.organizer_name || first.organizer_email)}.</p>
</body>
</html>`;
}

export async function deliverSeriesCancellationEmails(
  apiKey: string,
  recipients: string[],
  meetings: any[],
  reason?: string,
): Promise<DeliveryResult[]> {
  const subject = seriesCancelSubject(meetings);
  const html = seriesCancelHtml(meetings, reason);
  return deliverPaced(apiKey, recipients, (to) => ({
    to,
    subject,
    html,
    replyTo: meetings[0]?.organizer_email || '',
  }));
}