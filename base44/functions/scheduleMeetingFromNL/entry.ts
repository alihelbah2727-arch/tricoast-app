import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';

// Meet AI — schedules a meeting from natural language, e.g.
// "Book 30 minutes with Sarah tomorrow at 2pm". Parses the request into a
// structured meeting (title, start, duration, participants), checks the
// organizer's existing meetings for time conflicts, and creates the Meeting
// record. Returns the created meeting plus any overlapping meetings.
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const text = (body?.text || '').trim();
    if (!text) return Response.json({ error: 'text is required' }, { status: 400 });

    const nowIso = new Date().toISOString();
    const tzNote = 'America/Toronto (Eastern Time). Today is ' + nowIso + '.';

    const prompt = `You are the Meet AI scheduling assistant inside the Tri Coast OS operating system. Parse the user's natural-language meeting request into structured fields.

User request: "${text}"
Current time: ${tzNote}

Resolve relative dates (today, tomorrow, next Monday, etc.) to concrete ISO 8601 datetimes in the user's timezone. Return:
- title: a short meeting title.
- start_time: ISO 8601 datetime (e.g. 2026-08-27T14:00:00). If no time is given, default to the next 9:00am on the resolved day.
- duration_minutes: integer minutes (default 30 if not specified).
- participants: array of participant names/emails mentioned (may be empty).
- description: optional agenda if implied, otherwise empty string.

Only output JSON matching the schema. Do not include commentary.`;

    const llm = await base44.integrations.Core.InvokeLLM({
      prompt,
      response_json_schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          start_time: { type: 'string' },
          duration_minutes: { type: 'number' },
          participants: { type: 'array', items: { type: 'string' } },
          description: { type: 'string' }
        }
      }
    });

    const parsed = (llm && (llm as any).data) ? (llm as any).data : llm;
    const startTime = parsed?.start_time;
    const duration = Number(parsed?.duration_minutes) || 30;
    if (!startTime) return Response.json({ error: 'Could not determine a meeting time from the request' }, { status: 400 });

    const start = new Date(startTime);
    if (isNaN(start.getTime())) return Response.json({ error: 'Invalid start time' }, { status: 400 });
    const end = new Date(start.getTime() + duration * 60000);

    // Conflict check: load the organizer's upcoming meetings and find overlaps.
    const upcoming = await base44.entities.Meeting.filter(
      { organizer_email: user.email, status: 'scheduled' },
      '-start_time',
      200
    );
    const conflicts = (upcoming || []).filter((m: any) => {
      if (!m.start_time) return false;
      const ms = new Date(m.start_time).getTime();
      const me = m.end_time ? new Date(m.end_time).getTime() : ms + (m.duration_minutes || 30) * 60000;
      return start.getTime() < me && end.getTime() > ms;
    });

    const created = await base44.entities.Meeting.create({
      title: parsed?.title || 'Untitled Meeting',
      description: parsed?.description || '',
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      duration_minutes: duration,
      status: 'scheduled',
      provider: 'in_person',
      participants: Array.isArray(parsed?.participants) ? parsed.participants : [],
      organizer_email: user.email,
      organizer_name: user.full_name || '',
      notetaker_enabled: false,
      notetaker_consent: 'pending'
    });

    return Response.json({ ok: true, meeting: created, conflicts });
  } catch (error) {
    return Response.json({ error: error?.message || 'Unknown error' }, { status: 500 });
  }
}