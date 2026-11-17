import { createClientFromRequest } from 'npm:@base44/sdk@0.8.43';

// Public lookup behind an invitee's RSVP link. The unguessable token IS the
// check, so no sign-in is required — and only that invitee's own details and
// the meeting itself are returned, never the other invitees.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const token = String(body?.token || new URL(req.url).searchParams.get('token') || '').trim();
    if (!token) return Response.json({ error: 'This RSVP link is incomplete.' }, { status: 400 });

    const matches = await base44.asServiceRole.entities.MeetingRsvp.filter({ token });
    const rsvp = matches[0];
    if (!rsvp) return Response.json({ error: 'This RSVP link is not valid.' }, { status: 404 });

    const meeting = await base44.asServiceRole.entities.CalendarMeeting.get(rsvp.meeting_id)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));

    return Response.json({
      invitee_email: rsvp.invitee_email || '',
      status: rsvp.status || 'Pending',
      responded_at: rsvp.responded_at || null,
      meeting: meeting ? {
        title: meeting.title || '',
        description: meeting.description || '',
        meeting_date: meeting.meeting_date || '',
        start_time: meeting.start_time || '',
        end_time: meeting.end_time || '',
        organizer_name: meeting.organizer_name || meeting.organizer_email || '',
        meeting_link: meeting.meeting_link || '',
      } : null,
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}