// Functions covered: sendMeetingInvites, createRecurringMeetings, updateMeetingDetails,
//   cancelMeetingSeries, sendMeetingReminders, submitMeetingRsvp, getMeetingRsvp,
//   listMeetingRsvps, getMeetingRsvpCounts
// Findings referenced: A2 (scheduled job needs an admin identity)
//
// Plain English: staff create virtual (Jitsi) meetings, single or recurring.
// Each invitee gets an email with their own Accept/Decline token; edits email
// only newly added people and drop removed people's tokens; cancelling a series
// removes only the future occurrences and sends one email per person; a
// scheduled job sends 24h and 1h reminders exactly once. These tests check the
// records written, who is emailed, idempotency and the organizer-only rules.
// Synthetic data only. Date is faked (setTimeout stays real for email pacing).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeBase44, loadFunction, staff, useHarness } from './_helpers.js';

useHarness();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-06-01T14:00:00.000Z')); // 10:00 in Toronto
});
afterEach(() => vi.useRealTimers());

const SECRETS = { RESEND_API_KEY: 're_test_key' };
const build = async (name, { user = staff.pm(), data = {}, secrets = SECRETS } = {}) => {
  const env = createFakeBase44({ user, users: [staff.admin()], secrets, data });
  return { env, fn: await loadFunction(name, env) };
};
const sentTo = (env) => env.emails().flatMap((e) => e.to);

describe('sendMeetingInvites', () => {
  it('creates the meeting with a Jitsi link, gives each invitee an RSVP token and emails them their own links', async () => {
    const { env, fn } = await build('sendMeetingInvites');
    const res = await fn.call({
      title: 'Site kickoff', meeting_date: '2026-06-05', start_time: '09:00', end_time: '10:00',
      invitee_emails: ['A@Example.test', 'a@example.test', 'pm@example.test', 'not-an-email', 'b@example.test'],
    });
    expect(res.status).toBe(200);
    const m = env.records('CalendarMeeting')[0];
    expect(m).toMatchObject({
      title: 'Site kickoff', meeting_date: '2026-06-05', organizer_email: 'pm@example.test',
      invitee_emails: ['a@example.test', 'b@example.test'], invite_status: 'Sent', meeting_provider: 'Jitsi Meet',
    });
    expect(m.meeting_link).toMatch(/^https:\/\/meet\.jit\.si\/TriCoast-[0-9a-f]{10}$/);

    const rsvps = env.records('MeetingRsvp');
    expect(rsvps.map((r) => r.invitee_email).sort()).toEqual(['a@example.test', 'b@example.test']);
    const mails = env.emails();
    expect(mails.map((e) => e.to[0])).toEqual(['a@example.test', 'b@example.test']);
    expect(mails[0].subject).toMatch(/^Meeting invite: Site kickoff — Friday, June 5, 2026$/);
    expect(mails[0].raw.reply_to).toBe('pm@example.test');
    const tokenA = rsvps.find((r) => r.invitee_email === 'a@example.test').token;
    const tokenB = rsvps.find((r) => r.invitee_email === 'b@example.test').token;
    expect(mails[0].body).toContain(`/rsvp/${tokenA}?r=accept`);
    expect(mails[0].body).not.toContain(tokenB);
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'success', details: expect.stringContaining('sent=2|failed=0') });
  });

  it('a partial Resend failure marks the meeting Partial with the failing address', async () => {
    const { env, fn } = await build('sendMeetingInvites');
    env.onFetch((req) => req.json?.to === 'b@example.test', () => ({ status: 422, body: 'bad address' }));
    const res = await fn.call({ title: 'T', meeting_date: '2026-06-05', invitee_emails: ['a@example.test', 'b@example.test'] });
    expect(res.json.meeting).toMatchObject({ invite_status: 'Partial', invite_error: 'b@example.test: bad address' });
    expect(env.records('EmailLog')[0].status).toBe('partial');
  });

  it('validates title/date, needs a login, and flags Failed when email is not configured', async () => {
    const { env, fn } = await build('sendMeetingInvites', { secrets: {} });
    expect((await fn.call({ meeting_date: '2026-06-05' })).status).toBe(400);
    expect((await fn.call({ title: 'T', meeting_date: 'June 5' })).status).toBe(400);
    expect((await fn.call({ title: 'T', meeting_date: '2026-06-05' }, { anonymous: true })).status).toBe(401);
    const res = await fn.call({ title: 'T', meeting_date: '2026-06-05', invitee_emails: ['a@example.test'] });
    expect(res.json.meeting.invite_status).toBe('Failed');
    expect(env.emails()).toEqual([]);
  });
});

describe('createRecurringMeetings', () => {
  const body = {
    title: 'Weekly ops', meeting_date: '2026-06-02', start_time: '08:00', series_id: 'series-abc-123',
    recurrence_frequency: 'weekly', recurrence_interval: 1, recurrence_until: '2026-06-23',
    invitee_emails: ['a@example.test'],
  };

  it('creates one record per weekly date (own link, sequence numbers) and invites per occurrence', async () => {
    const { env, fn } = await build('createRecurringMeetings');
    const res = await fn.call(body);
    const meetings = env.records('CalendarMeeting');
    expect(meetings.map((m) => m.meeting_date)).toEqual(['2026-06-02', '2026-06-09', '2026-06-16', '2026-06-23']);
    expect(meetings.map((m) => m.series_sequence)).toEqual([1, 2, 3, 4]);
    expect(meetings.every((m) => m.series_total === 4 && m.series_id === 'series-abc-123')).toBe(true);
    expect(new Set(meetings.map((m) => m.meeting_link)).size).toBe(4);
    expect(res.json).toMatchObject({ emailed_meetings: 4, pending_meetings: 0, series: { count: 4, truncated: false } });
    expect(sentTo(env)).toEqual(Array(4).fill('a@example.test'));
    // One RSVP token per occurrence, so answers are per date.
    expect(new Set(env.records('MeetingRsvp').map((r) => r.meeting_id)).size).toBe(4);
  });

  it('a retried save with the same series id returns the existing meetings and creates/sends nothing', async () => {
    const { env, fn } = await build('createRecurringMeetings');
    await fn.call({ ...body, invitee_emails: [] });
    const again = await fn.call(body);
    expect(again.json.series).toMatchObject({ already_created: true, count: 4 });
    expect(env.records('CalendarMeeting')).toHaveLength(4);
    expect(env.emails()).toEqual([]);
  });

  it('rejects a missing series id, an end before the start, and missing title', async () => {
    const { env, fn } = await build('createRecurringMeetings');
    expect((await fn.call({ ...body, series_id: 'x' })).status).toBe(400);
    expect((await fn.call({ ...body, recurrence_until: '2026-05-01' })).json.error).toBe('The end date must be on or after the first meeting');
    expect((await fn.call({ ...body, title: '' })).status).toBe(400);
    expect(env.records('CalendarMeeting')).toEqual([]);
  });
});

describe('updateMeetingDetails', () => {
  const seed = () => ({
    CalendarMeeting: [{ id: 'm1', title: 'Old', meeting_date: '2026-06-05', organizer_email: 'pm@example.test', invitee_emails: ['a@example.test', 'b@example.test'] }],
    MeetingRsvp: [
      { meeting_id: 'm1', invitee_email: 'a@example.test', token: 'tok-a', status: 'Accepted' },
      { meeting_id: 'm1', invitee_email: 'b@example.test', token: 'tok-b', status: 'Pending' },
    ],
  });

  it('emails only newly added attendees, keeps existing RSVPs and drops the removed person\'s token', async () => {
    const { env, fn } = await build('updateMeetingDetails', { data: seed() });
    const res = await fn.call({ meeting_id: 'm1', title: 'New title', meeting_date: '2026-06-06', invitee_emails: ['a@example.test', 'c@example.test'] });
    expect(res.json).toMatchObject({ added: ['c@example.test'], removed: ['b@example.test'] });
    expect(env.records('CalendarMeeting')[0]).toMatchObject({ title: 'New title', meeting_date: '2026-06-06', invitee_emails: ['a@example.test', 'c@example.test'], invite_status: 'Sent' });
    expect(sentTo(env)).toEqual(['c@example.test']);
    const rsvps = env.records('MeetingRsvp');
    expect(rsvps.find((r) => r.invitee_email === 'a@example.test')).toMatchObject({ token: 'tok-a', status: 'Accepted' });
    expect(rsvps.find((r) => r.invitee_email === 'b@example.test')).toBeUndefined();
  });

  it('series edit updates this and later occurrences only; past ones and other dates keep their slot', async () => {
    const { env, fn } = await build('updateMeetingDetails', {
      data: {
        CalendarMeeting: [
          { id: 's0', series_id: 'ser1', meeting_date: '2026-05-25', title: 'Ops', organizer_email: 'pm@example.test', invitee_emails: [] },
          { id: 's1', series_id: 'ser1', meeting_date: '2026-06-08', title: 'Ops', organizer_email: 'pm@example.test', invitee_emails: [] },
          { id: 's2', series_id: 'ser1', meeting_date: '2026-06-15', title: 'Ops', organizer_email: 'pm@example.test', invitee_emails: [] },
        ],
      },
    });
    const res = await fn.call({ meeting_id: 's1', apply_to_series: true, title: 'Ops v2', meeting_date: '2026-06-09', invitee_emails: ['a@example.test'] });
    const byId = Object.fromEntries(env.records('CalendarMeeting').map((m) => [m.id, m]));
    expect(byId.s0.title).toBe('Ops');
    expect(byId.s1).toMatchObject({ title: 'Ops v2', meeting_date: '2026-06-09' });
    expect(byId.s2).toMatchObject({ title: 'Ops v2', meeting_date: '2026-06-15', invitee_emails: ['a@example.test'] });
    expect(res.json.series).toMatchObject({ updated: 2, emailed: 2, unsent_dates: [] });
    expect(sentTo(env)).toEqual(['a@example.test', 'a@example.test']);
  });

  it('only the organizer or an admin may edit', async () => {
    const { env, fn } = await build('updateMeetingDetails', { user: staff.rep(), data: seed() });
    expect((await fn.call({ meeting_id: 'm1', title: 'Hijack', meeting_date: '2026-06-05' })).status).toBe(403);
    expect(env.records('CalendarMeeting')[0].title).toBe('Old');
    const admin = await build('updateMeetingDetails', { user: staff.admin(), data: seed() });
    expect((await admin.fn.call({ meeting_id: 'm1', title: 'Fixed', meeting_date: '2026-06-05', invitee_emails: ['a@example.test', 'b@example.test'] })).status).toBe(200);
    expect(admin.env.emails()).toEqual([]);
    expect((await admin.fn.call({ meeting_id: 'zz', title: 'x', meeting_date: '2026-06-05' })).status).toBe(404);
  });
});

describe('cancelMeetingSeries', () => {
  const data = () => ({
    CalendarMeeting: [
      { id: 'p', series_id: 'ser', meeting_date: '2026-05-25', title: 'Ops', organizer_email: 'pm@example.test', invitee_emails: ['a@example.test'] },
      { id: 'f1', series_id: 'ser', meeting_date: '2026-06-01', title: 'Ops', organizer_email: 'pm@example.test', invitee_emails: ['a@example.test'] },
      { id: 'f2', series_id: 'ser', meeting_date: '2026-06-08', title: 'Ops', organizer_email: 'pm@example.test', invitee_emails: ['a@example.test', 'b@example.test'] },
    ],
    MeetingRsvp: [{ meeting_id: 'p', invitee_email: 'a@example.test', token: 't0', status: 'Accepted' }, { meeting_id: 'f2', invitee_email: 'b@example.test', token: 't2' }],
  });

  it('removes today and future occurrences, keeps the past one and its RSVP, one email per person', async () => {
    const { env, fn } = await build('cancelMeetingSeries', { data: data() });
    const res = await fn.call({ meeting_id: 'f2', reason: 'Project finished' });
    expect(res.json).toMatchObject({ cancelled: 2, sent: 2, failed: 0, dates: ['2026-06-01', '2026-06-08'] });
    expect(env.records('CalendarMeeting').map((m) => m.id)).toEqual(['p']);
    expect(env.records('MeetingRsvp').map((r) => r.meeting_id)).toEqual(['p']);
    expect(sentTo(env).sort()).toEqual(['a@example.test', 'b@example.test']);
    expect(env.emails()[0].subject).toBe('Cancelled: Ops — 2 upcoming meetings');
    expect(env.emails()[0].body).toContain('Project finished');
  });

  it('a non-organizer is refused and nothing is deleted', async () => {
    const { env, fn } = await build('cancelMeetingSeries', { user: staff.rep(), data: data() });
    expect((await fn.call({ meeting_id: 'f2' })).status).toBe(403);
    expect(env.records('CalendarMeeting')).toHaveLength(3);
    expect(env.emails()).toEqual([]);
  });
});

describe('sendMeetingReminders (scheduled)', () => {
  const data = () => ({
    CalendarMeeting: [
      // 09:30 Toronto tomorrow = 23.5h away -> 24h reminder
      { id: 'tom', title: 'Tomorrow', meeting_date: '2026-06-02', start_time: '09:30', meeting_link: 'https://meet.jit.si/x', invitee_emails: ['a@example.test'] },
      // 10:30 Toronto today = 30 min away -> 1h reminder
      { id: 'soon', title: 'Soon', meeting_date: '2026-06-01', start_time: '10:30', meeting_link: 'https://meet.jit.si/y', invitee_emails: ['b@example.test'] },
      // 2 minutes away -> too late for the 1h reminder
      { id: 'now', title: 'Now', meeting_date: '2026-06-01', start_time: '10:02', meeting_link: 'https://meet.jit.si/z', invitee_emails: ['c@example.test'] },
      // already reminded
      { id: 'done', title: 'Done', meeting_date: '2026-06-01', start_time: '10:40', meeting_link: 'https://meet.jit.si/w', invitee_emails: ['d@example.test'], reminder_1h_sent_at: '2026-06-01T13:50:00.000Z' },
    ],
  });

  it('sends each due reminder once (Toronto time) and stamps it; a second run sends nothing', async () => {
    const { env, fn } = await build('sendMeetingReminders', { user: staff.admin(), data: data() });
    const res = await fn.call({});
    expect(res.json.reminders).toEqual([
      { meeting_id: 'tom', window: '24h', sent: 1, failed: 0 },
      { meeting_id: 'soon', window: '1h', sent: 1, failed: 0 },
    ]);
    expect(env.emails().map((e) => [e.to[0], e.subject])).toEqual([
      ['a@example.test', 'Reminder: Tomorrow starts in 24 hours'],
      ['b@example.test', 'Reminder: Soon starts in 1 hour'],
    ]);
    const byId = Object.fromEntries(env.records('CalendarMeeting').map((m) => [m.id, m]));
    expect(byId.tom.reminder_24h_sent_at).toBeTruthy();
    expect(byId.soon.reminder_1h_sent_at).toBeTruthy();

    await fn.call({});
    expect(env.emails()).toHaveLength(2);
  });

  it('dry run sends nothing; non-admin is refused', async () => {
    const { env, fn } = await build('sendMeetingReminders', { user: staff.admin(), data: data() });
    expect((await fn.call({ dry_run: true })).json.reminders.every((r) => r.dry_run)).toBe(true);
    expect(env.emails()).toEqual([]);
    const pm = await build('sendMeetingReminders', { data: data() });
    expect((await pm.fn.call({})).status).toBe(403);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: scheduled run identity (A2)', () => {
    it('a scheduled run without a user is refused (401), so no reminders go out', async () => {
      const { env, fn } = await build('sendMeetingReminders', { data: data() });
      expect((await fn.call({}, { anonymous: true })).status).toBe(401);
      expect(env.emails()).toEqual([]);
    });
  });
});

describe('RSVP endpoints', () => {
  const data = () => ({
    CalendarMeeting: [{ id: 'm1', title: 'Kickoff', meeting_date: '2026-06-05', organizer_email: 'pm@example.test', invitee_emails: ['a@example.test', 'b@example.test', 'c@example.test'], meeting_link: 'https://meet.jit.si/k' }],
    MeetingRsvp: [
      { id: 'r-a', meeting_id: 'm1', invitee_email: 'a@example.test', token: 'tok-a', status: 'Pending' },
      { id: 'r-b', meeting_id: 'm1', invitee_email: 'b@example.test', token: 'tok-b', status: 'Declined' },
      { id: 'r-x', meeting_id: 'gone', invitee_email: 'x@example.test', token: 'tok-x', status: 'Pending' },
    ],
  });

  it('submitMeetingRsvp: the token answers for its own invitee only; repeat clicks update the same row', async () => {
    const { env, fn } = await build('submitMeetingRsvp', { data: data() });
    const res = await fn.call({ token: 'tok-a', response: 'ACCEPT' }, { anonymous: true });
    expect(res.json).toMatchObject({ status: 'Accepted', invitee_email: 'a@example.test' });
    await fn.call({ token: 'tok-a', response: 'declined' }, { anonymous: true });
    const rows = env.records('MeetingRsvp');
    expect(rows.find((r) => r.id === 'r-a').status).toBe('Declined');
    expect(rows.find((r) => r.id === 'r-b').status).toBe('Declined');
    expect(rows).toHaveLength(3);
  });

  it('submitMeetingRsvp: bad token 404, bad choice 400, cancelled meeting 410', async () => {
    const { fn } = await build('submitMeetingRsvp', { data: data() });
    expect((await fn.call({ token: 'nope', response: 'accept' }, { anonymous: true })).status).toBe(404);
    expect((await fn.call({ token: 'tok-a', response: 'maybe' }, { anonymous: true })).status).toBe(400);
    expect((await fn.call({ response: 'accept' }, { anonymous: true })).status).toBe(400);
    const gone = await fn.call({ token: 'tok-x', response: 'accept' }, { anonymous: true });
    expect(gone.status).toBe(410);
    expect(gone.json.cancelled).toBe(true);
  });

  it('getMeetingRsvp: returns only that invitee and the meeting basics, never other invitees', async () => {
    const { fn } = await build('getMeetingRsvp', { data: data() });
    const res = await fn.call({ token: 'tok-b' }, { anonymous: true });
    expect(res.json).toEqual({
      invitee_email: 'b@example.test', status: 'Declined', responded_at: null,
      meeting: { title: 'Kickoff', description: '', meeting_date: '2026-06-05', start_time: '', end_time: '', organizer_name: 'pm@example.test', meeting_link: 'https://meet.jit.si/k' },
    });
    expect(JSON.stringify(res.json)).not.toContain('a@example.test');
    expect((await fn.call({ token: 'tok-x' }, { anonymous: true })).json.meeting).toBeNull();
    expect((await fn.call({}, { anonymous: true })).status).toBe(400);
  });

  it('listMeetingRsvps: statuses without tokens; needs login and an existing meeting', async () => {
    const { fn } = await build('listMeetingRsvps', { data: data() });
    const res = await fn.call({ meeting_id: 'm1' });
    expect(res.json.rsvps).toEqual([
      { email: 'a@example.test', status: 'Pending', responded_at: null },
      { email: 'b@example.test', status: 'Declined', responded_at: null },
    ]);
    expect(JSON.stringify(res.json)).not.toContain('tok-');
    expect((await fn.call({ meeting_id: 'm1' }, { anonymous: true })).status).toBe(401);
    expect((await fn.call({ meeting_id: 'zz' })).status).toBe(404);
  });

  it('getMeetingRsvpCounts: accepted/declined/awaiting against the invitee list', async () => {
    const { fn } = await build('getMeetingRsvpCounts', { data: data() });
    const res = await fn.call({ meeting_ids: ['m1', 'm1', 'unknown'] });
    expect(res.json.counts).toEqual({ m1: { accepted: 0, declined: 1, awaiting: 2, total: 3 } });
    expect((await fn.call({})).json).toEqual({ counts: {} });
  });
});
