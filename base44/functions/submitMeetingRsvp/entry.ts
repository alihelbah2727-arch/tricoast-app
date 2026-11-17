import { createClientFromRequest } from 'npm:@base44/sdk@0.8.43';

// Records an invitee's Accept / Decline from their own RSVP link. Repeat clicks
// are safe: the same token always updates the same record. A deleted (cancelled)
// meeting no longer accepts responses.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const token = String(body?.token || '').trim();
    const raw = String(body?.response || '').trim().toLowerCase();
    const response = raw === 'accept' || raw === 'accepted' ? 'Accepted'
      : raw === 'decline' || raw === 'declined' ? 'Declined'
      : '';

    if (!token) return Response.json({ error: 'This RSVP link is incomplete.' }, { status: 400 });
    if (!response) return Response.json({ error: 'Choose accept or decline.' }, { status: 400 });

    const matches = await base44.asServiceRole.entities.MeetingRsvp.filter({ token });
    const rsvp = matches[0];
    if (!rsvp) return Response.json({ error: 'This RSVP link is not valid.' }, { status: 404 });

    const meeting = await base44.asServiceRole.entities.CalendarMeeting.get(rsvp.meeting_id)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!meeting) {
      return Response.json({ error: 'This meeting has been cancelled.', cancelled: true }, { status: 410 });
    }

    const responded_at = new Date().toISOString();
    await base44.asServiceRole.entities.MeetingRsvp.update(rsvp.id, { status: response, responded_at });

    return Response.json({ status: response, responded_at, invitee_email: rsvp.invitee_email || '' });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}