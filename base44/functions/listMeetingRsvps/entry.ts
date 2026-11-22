import { createClientFromRequest } from 'npm:@base44/sdk@0.8.43';

// RSVP statuses for the meeting details card. The caller may only see meetings
// their own access allows (checked through the user-scoped read); tokens are
// never returned, only each invitee's response.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const meetingId = String(body?.meeting_id || '').trim();
    if (!meetingId) return Response.json({ error: 'meeting_id is required' }, { status: 400 });

    const meeting = await base44.entities.CalendarMeeting.get(meetingId)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!meeting) return Response.json({ error: 'Meeting not found' }, { status: 404 });

    const rows = await base44.asServiceRole.entities.MeetingRsvp.filter({ meeting_id: meetingId });
    return Response.json({
      rsvps: (rows || []).map((r: any) => ({
        email: String(r.invitee_email || '').toLowerCase(),
        status: r.status || 'Pending',
        responded_at: r.responded_at || null,
      })),
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}