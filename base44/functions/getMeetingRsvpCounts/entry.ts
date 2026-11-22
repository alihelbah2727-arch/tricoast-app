import { createClientFromRequest } from 'npm:@base44/sdk@0.8.43';

// Accepted / declined / awaiting-response counts per virtual meeting, for the
// calendar chips. Only meetings the caller may read are counted, and no invitee
// identity or token is returned.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const ids = Array.isArray(body?.meeting_ids)
      ? Array.from(new Set(body.meeting_ids.map(String).filter(Boolean))).slice(0, 500)
      : [];
    if (!ids.length) return Response.json({ counts: {} });

    // User-scoped read: any meeting the caller cannot see is simply not counted.
    const meetings = await base44.entities.CalendarMeeting
      .filter({ id: { $in: ids } }, null, 500)
      .catch(() => []);
    if (!meetings.length) return Response.json({ counts: {} });

    const visibleIds = meetings.map((m: any) => m.id);
    const rows = await base44.asServiceRole.entities.MeetingRsvp
      .filter({ meeting_id: { $in: visibleIds } }, null, 2000)
      .catch(() => []);

    const tally: Record<string, { accepted: number; declined: number }> = {};
    visibleIds.forEach((id: string) => { tally[id] = { accepted: 0, declined: 0 }; });
    (rows || []).forEach((r: any) => {
      const t = tally[r.meeting_id];
      if (!t) return;
      if (r.status === 'Accepted') t.accepted += 1;
      else if (r.status === 'Declined') t.declined += 1;
    });

    const counts: Record<string, any> = {};
    meetings.forEach((m: any) => {
      const organizer = String(m.organizer_email || '').trim().toLowerCase();
      const invitees = Array.from(new Set(
        (Array.isArray(m.invitee_emails) ? m.invitee_emails : [])
          .map((e: any) => String(e || '').trim().toLowerCase())
          .filter((e: string) => e && e !== organizer),
      ));
      const t = tally[m.id];
      const total = invitees.length;
      const awaiting = Math.max(0, total - t.accepted - t.declined);
      counts[m.id] = { accepted: t.accepted, declined: t.declined, awaiting, total };
    });

    return Response.json({ counts });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}