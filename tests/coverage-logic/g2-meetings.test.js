/**
 * Coverage: base44/shared/meetingRecurrence.ts, meetingInvites.ts, meetingRsvp.ts.
 * Findings: D24 (meetings not backed up) is pinned elsewhere (tests/backupPlan.test.js).
 * No new defects found here; dates are computed in UTC from YYYY-MM-DD strings, so the
 * D6 local-vs-UTC shift does not occur in these modules (checked below for a series that
 * crosses the November DST change).
 *
 * Plain English: recurring virtual meetings are capped at 20 occurrences; monthly series
 * keep the first meeting's day (Jan 31 -> Feb 28 -> Mar 31). Invitation, reminder and
 * cancellation emails escape every user value, show 12-hour times, carry per-invitee
 * Accept/Decline links, and are sent one at a time with one retry when Resend rate-limits.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createFakeBase44, activate, deactivate } from '../harness/index.js';
import {
  MAX_OCCURRENCES, buildOccurrenceDates, formatSeriesEnd, describeRecurrence,
} from '../../base44/shared/meetingRecurrence.ts';
import * as inv from '../../base44/shared/meetingInvites.ts';
import { appBaseUrl, rsvpLinks, ensureMeetingRsvps } from '../../base44/shared/meetingRsvp.ts';

let env;
function setup(opts = {}) { env = createFakeBase44(opts); activate(env); return env; }
afterEach(() => { deactivate(); vi.useRealTimers(); });

describe('buildOccurrenceDates', () => {
  it('weekly across the Nov 1 2026 DST change stays on the same weekday', () => {
    expect(buildOccurrenceDates({ startDate: '2026-10-22', until: '2026-11-12' })).toEqual({
      dates: ['2026-10-22', '2026-10-29', '2026-11-05', '2026-11-12'], truncated: false,
    });
  });

  it('monthly from Jan 31 clamps to month end and returns to the 31st', () => {
    expect(buildOccurrenceDates({ startDate: '2027-01-31', frequency: 'monthly', until: '2027-05-31' }).dates)
      .toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
    expect(buildOccurrenceDates({ startDate: '2028-01-31', frequency: 'monthly', until: '2028-02-29' }).dates)
      .toEqual(['2028-01-31', '2028-02-29']); // leap year
  });

  it('monthly every 5 months crosses year boundaries', () => {
    expect(buildOccurrenceDates({ startDate: '2026-11-15', frequency: 'monthly', interval: 5, until: '2027-12-31' }).dates)
      .toEqual(['2026-11-15', '2027-04-15', '2027-09-15']);
  });

  it('daily every 2 days; interval clamped to 1..12; unknown frequency = weekly', () => {
    expect(buildOccurrenceDates({ startDate: '2026-12-30', frequency: 'daily', interval: 2, until: '2027-01-04' }).dates)
      .toEqual(['2026-12-30', '2027-01-01', '2027-01-03']);
    expect(buildOccurrenceDates({ startDate: '2026-01-01', frequency: 'daily', interval: 0, until: '2026-01-02' }).dates).toHaveLength(2);
    expect(buildOccurrenceDates({ startDate: '2026-01-01', frequency: 'daily', interval: 99, until: '2026-01-25' }).dates)
      .toEqual(['2026-01-01', '2026-01-13', '2026-01-25']);
    expect(buildOccurrenceDates({ startDate: '2026-01-01', frequency: 'yearly', until: '2026-01-08' }).dates).toEqual(['2026-01-01', '2026-01-08']);
  });

  it('caps at 20 occurrences and says so', () => {
    const r = buildOccurrenceDates({ startDate: '2026-01-01', frequency: 'daily', until: '2026-12-31' });
    expect(MAX_OCCURRENCES).toBe(20);
    expect(r.dates).toHaveLength(20);
    expect(r.dates.at(-1)).toBe('2026-01-20');
    expect(r.truncated).toBe(true);
  });

  it('a single-day series is one meeting', () => {
    expect(buildOccurrenceDates({ startDate: '2026-05-05', until: '2026-05-05' })).toEqual({ dates: ['2026-05-05'], truncated: false });
  });

  it('validation errors', () => {
    expect(buildOccurrenceDates({ startDate: '05/05/2026', until: '2026-06-01' }).error).toBe('A valid first meeting date is required');
    expect(buildOccurrenceDates({ startDate: '2026-05-05', until: '' }).error).toBe('An end date is required for a recurring meeting');
    expect(buildOccurrenceDates({ startDate: '2026-05-05', until: '2026-05-04' }).error).toBe('The end date must be on or after the first meeting');
  });

  it('describeRecurrence / formatSeriesEnd', () => {
    expect(formatSeriesEnd('2026-12-31')).toBe('Dec 31, 2026');
    expect(formatSeriesEnd('bad')).toBe('');
    expect(describeRecurrence({ until: '2026-12-31' })).toBe('Every week until Dec 31, 2026');
    expect(describeRecurrence({ frequency: 'monthly', interval: 3 })).toBe('Every 3 months');
    expect(describeRecurrence({ frequency: 'daily', interval: '1' })).toBe('Every day');
    expect(describeRecurrence({ frequency: 'hourly', interval: 2 })).toBe('Every 2 weeks');
  });
});

const meeting = {
  id: 'm1', title: 'Kitchen <review> & "plan"', meeting_date: '2026-11-23', start_time: '09:05', end_time: '13:30',
  organizer_name: 'Test Organizer', organizer_email: 'org@example.test', meeting_link: 'https://meet.test/abc?x=1&y=2',
  description: 'Line 1\n<b>Line 2</b>', invitee_emails: [' A@Example.test ', 'b@example.test', 'org@example.test', '', 'a@example.test'],
};

describe('meetingInvites formatting', () => {
  it('esc / prettyTime / longDate', () => {
    expect(inv.esc('<a href="x">&</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
    expect(inv.esc(null)).toBe('');
    expect(inv.esc(0)).toBe('0');
    expect(['00:00', '09:05', '12:00', '12:30', '23:59', ' 7:15 ', '9am', ''].map(inv.prettyTime))
      .toEqual(['12:00 AM', '9:05 AM', '12:00 PM', '12:30 PM', '11:59 PM', '7:15 AM', '9am', '']);
    expect(inv.longDate('2026-11-23')).toBe('Monday, November 23, 2026');
    expect(inv.longDate('nope')).toBe('nope');
    expect(inv.EMAIL_RE.test('a@b.co')).toBe(true);
    expect(inv.EMAIL_RE.test('a@b')).toBe(false);
  });

  it('subjects', () => {
    expect(inv.inviteSubject(meeting)).toBe('Meeting invite: Kitchen <review> & "plan" — Monday, November 23, 2026');
    expect(inv.inviteSubject(meeting, '2026-11-20')).toBe('Meeting moved: Kitchen <review> & "plan" — now Monday, November 23, 2026');
    expect(inv.reminderSubject(meeting, '24h')).toBe('Reminder: Kitchen <review> & "plan" starts in 24 hours');
    expect(inv.reminderSubject(meeting, '1h')).toBe('Reminder: Kitchen <review> & "plan" starts in 1 hour');
    expect(inv.cancelSubject(meeting)).toBe('Cancelled: Kitchen <review> & "plan" — Monday, November 23, 2026');
    expect(inv.seriesCancelSubject([meeting])).toBe('Cancelled: Kitchen <review> & "plan" — 1 upcoming meeting');
    expect(inv.seriesCancelSubject([meeting, meeting, meeting])).toBe('Cancelled: Kitchen <review> & "plan" — 3 upcoming meetings');
    expect(inv.seriesCancelSubject([])).toBe('Cancelled: Meeting series — 0 upcoming meetings');
  });

  it('invite html: escaped values, time range, RSVP links only with a token', () => {
    setup({ env: { APP_BASE_URL: 'https://staging.example.test/' } });
    const html = inv.inviteHtml(meeting, undefined, 'tok123');
    expect(html).toContain('Kitchen &lt;review&gt; &amp; &quot;plan&quot;');
    expect(html).not.toContain('<review>');
    expect(html).toContain('9:05 AM – 1:30 PM');
    expect(html).toContain('&lt;b&gt;Line 2&lt;/b&gt;');
    expect(html).toContain('href="https://meet.test/abc?x=1&amp;y=2"');
    expect(html).toContain('href="https://staging.example.test/rsvp/tok123?r=accept"');
    expect(html).toContain("You're invited to a virtual meeting");
    expect(inv.inviteHtml(meeting)).not.toContain('Will you attend?');
    const moved = inv.inviteHtml({ ...meeting, start_time: '', end_time: '', description: '' }, '2026-11-20');
    expect(moved).toContain('This meeting has been moved');
    expect(moved).toContain('Friday, November 20, 2026');
    expect(moved).not.toContain('>Time<');
  });

  it('reminder / cancel / series-cancel html', () => {
    expect(inv.reminderHtml(meeting, '1h')).toContain('Your meeting starts in 1 hour');
    expect(inv.reminderHtml({ ...meeting, organizer_name: '' }, '24h')).toContain('on behalf of org@example.test');
    const cancel = inv.cancelHtml(meeting, 'Owner <away>');
    expect(cancel).toContain('This meeting has been cancelled');
    expect(cancel).toContain('<strong>Reason:</strong> Owner &lt;away&gt;');
    expect(inv.cancelHtml(meeting)).not.toContain('Reason:');
    const series = inv.seriesCancelHtml([meeting, { ...meeting, meeting_date: '2026-11-30' }], 'Moved to in-person');
    expect(series).toContain('<li style="margin-bottom:4px;">Monday, November 30, 2026</li>');
    expect(series).toContain('Scheduled time was 9:05 AM – 1:30 PM.');
    expect(inv.seriesCancelHtml([])).toContain('on behalf of .');
  });
});

describe('meeting delivery through Resend (fake network)', () => {
  it('sendMeetingEmail posts one email with reply_to only when the organizer email is valid', async () => {
    setup();
    expect(await inv.sendMeetingEmail('re_key', 'a@example.test', meeting)).toEqual({ email: 'a@example.test', status: 'sent' });
    const [call] = env.fetch.calls(/resend/);
    expect(call.json).toMatchObject({ from: 'Tri Coast OS <noreply@tricoast-os.com>', to: 'a@example.test', reply_to: 'org@example.test' });
    expect(call.headers.authorization).toBe('Bearer re_key');
    await inv.sendMeetingEmail('k', 'b@example.test', { ...meeting, organizer_email: 'not-an-email' });
    expect(env.fetch.calls(/resend/)[1].json.reply_to).toBeUndefined();
  });

  it('a refusal or network error is a failed result with detail, not a throw', async () => {
    setup({ fetch: [{ match: /resend/, respond: () => ({ status: 422, body: 'x'.repeat(300) }) }] });
    expect(await inv.sendMeetingEmail('k', 'a@example.test', meeting)).toEqual({ email: 'a@example.test', status: 'failed', error: 'x'.repeat(200) });
    env.fetch.on(/resend/, () => new Error('offline'));
    expect(await inv.sendMeetingEmail('k', 'a@example.test', meeting)).toEqual({ email: 'a@example.test', status: 'failed', error: 'offline' });
  });

  it('paced delivery: one at a time, a rate-limited send is retried once, per-invitee RSVP token', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    let n = 0;
    setup({ fetch: [{ match: /resend/, respond: () => { n += 1; return n === 1 ? { status: 429, body: 'Too many requests' } : { json: { id: 'ok' } }; } }] });
    const p = inv.deliverMeetingEmails('k', ['A@example.test', 'b@example.test'], meeting, undefined, { 'a@example.test': 'TOKA' });
    await vi.runAllTimersAsync();
    expect(await p).toEqual([{ email: 'A@example.test', status: 'sent' }, { email: 'b@example.test', status: 'sent' }]);
    const calls = env.fetch.calls(/resend/);
    expect(calls).toHaveLength(3);
    expect(calls[1].json.html).toContain('/rsvp/TOKA?r=accept');
    expect(calls[2].json.html).not.toContain('/rsvp/');
  });

  it('a non-rate-limit failure is not retried', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    setup({ fetch: [{ match: /resend/, respond: () => ({ status: 400, body: 'invalid to' }) }] });
    const p = inv.deliverReminderEmails('k', ['a@example.test'], meeting, '24h');
    await vi.runAllTimersAsync();
    expect(await p).toEqual([{ email: 'a@example.test', status: 'failed', error: 'invalid to' }]);
    expect(env.fetch.calls(/resend/)).toHaveLength(1);
    expect(env.fetch.calls()[0].json.subject).toBe('Reminder: Kitchen <review> & "plan" starts in 24 hours');
  });

  it('cancellation and series-cancellation deliveries use their own templates', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    setup();
    const p1 = inv.deliverCancellationEmails('k', ['a@example.test'], meeting, 'Sick');
    const p2 = inv.deliverSeriesCancellationEmails('k', ['b@example.test'], [meeting, meeting], 'Done');
    await vi.runAllTimersAsync();
    await p1; await p2;
    const [c1, c2] = env.fetch.calls(/resend/);
    expect(c1.json.subject).toMatch(/^Cancelled: /);
    expect(c1.json.html).toContain('Sick');
    expect(c2.json.subject).toBe('Cancelled: Kitchen <review> & "plan" — 2 upcoming meetings');
    expect(c2.json.reply_to).toBe('org@example.test');
  });
});

describe('meetingRsvp', () => {
  it('appBaseUrl uses APP_BASE_URL only when it is an http(s) URL, without trailing slashes', () => {
    setup({ env: { APP_BASE_URL: ' https://x.example.test/// ' } });
    expect(appBaseUrl()).toBe('https://x.example.test');
    deactivate();
    setup({ env: { APP_BASE_URL: 'x.example.test' } });
    expect(appBaseUrl()).toBe('https://tricoast-os.base44.app');
    expect(rsvpLinks('T')).toEqual({
      page: 'https://tricoast-os.base44.app/rsvp/T',
      accept: 'https://tricoast-os.base44.app/rsvp/T?r=accept',
      decline: 'https://tricoast-os.base44.app/rsvp/T?r=decline',
    });
  });

  it('creates one 40-hex token per new invitee (organizer excluded, de-duplicated) and keeps existing ones', async () => {
    setup({ data: { MeetingRsvp: [{ meeting_id: 'm1', invitee_email: 'B@example.test', token: 'existing', status: 'Accepted' }] } });
    const tokens = await ensureMeetingRsvps(env.client, meeting);
    expect(Object.keys(tokens).sort()).toEqual(['a@example.test', 'b@example.test']);
    expect(tokens['b@example.test']).toBe('existing');
    expect(tokens['a@example.test']).toMatch(/^[0-9a-f]{40}$/);
    const rows = await env.store.find('MeetingRsvp', {});
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.invitee_email === 'a@example.test').status).toBe('Pending');
    // Re-sending keeps the same tokens and creates nothing new.
    expect(await ensureMeetingRsvps(env.client, meeting)).toEqual(tokens);
    expect(await env.store.find('MeetingRsvp', {})).toHaveLength(2);
  });

  it('no invitees -> no reads; an empty bulk result is re-read', async () => {
    setup();
    expect(await ensureMeetingRsvps(env.client, { id: 'm2', invitee_emails: ['org@example.test'], organizer_email: 'ORG@example.test' })).toEqual({});
    expect(await ensureMeetingRsvps(env.client, null)).toEqual({});
    const rows = [];
    const fake = { asServiceRole: { entities: { MeetingRsvp: {
      filter: async () => rows,
      bulkCreate: async (r) => { rows.push(...r); return []; },
    } } } };
    const t = await ensureMeetingRsvps(fake, { id: 'm3', invitee_emails: ['x@example.test'] });
    expect(t['x@example.test']).toMatch(/^[0-9a-f]{40}$/);
  });
});
