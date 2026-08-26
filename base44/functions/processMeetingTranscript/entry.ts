import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';

// Meet AI — processes a meeting transcript into a structured summary,
// key discussion points, decisions, action items, and follow-ups using the
// OS LLM integration. Results are persisted onto the Meeting record so they
// become searchable meeting memory and action items can be converted to Tasks.
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json();
    const meetingId = body?.meeting_id;
    const transcript = (body?.transcript || '').trim();
    if (!meetingId) return Response.json({ error: 'meeting_id is required' }, { status: 400 });
    if (!transcript) return Response.json({ error: 'transcript is required' }, { status: 400 });

    const meeting = await base44.entities.Meeting.get(meetingId);
    if (!meeting) return Response.json({ error: 'Meeting not found' }, { status: 404 });

    const prompt = `You are the Meet AI notetaker for the Tri Coast OS operating system. Analyze the following meeting transcript and produce a structured record of the meeting.

Meeting title: ${meeting.title || '(untitled)'}
Participants: ${(meeting.participants || []).join(', ') || 'unknown'}
Date: ${meeting.start_time || 'unknown'}

Transcript:
"""
${transcript.slice(0, 30000)}
"""

Extract:
- summary: a concise 3-6 sentence overview of what was discussed and the outcome.
- key_points: the most important discussion points (array of short strings).
- decisions: explicit decisions that were agreed upon (array of short strings).
- action_items: concrete next-step tasks. For each, include a short "text", the "assignee" if mentioned, and a "due_date" in YYYY-MM-DD format ONLY if a date is explicitly mentioned or implied (otherwise null).
- follow_ups: reminders to revisit something or follow up with someone (array of short strings).

Be precise and grounded only in the transcript. Do not invent details. If the transcript is too short or unclear, return empty arrays and a brief summary noting that.`;

    const llm = await base44.integrations.Core.InvokeLLM({
      prompt,
      response_json_schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          key_points: { type: 'array', items: { type: 'string' } },
          decisions: { type: 'array', items: { type: 'string' } },
          action_items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                text: { type: 'string' },
                assignee: { type: 'string' },
                due_date: { type: 'string' }
              }
            }
          },
          follow_ups: { type: 'array', items: { type: 'string' } }
        }
      }
    });

    const result = (llm && (llm as any).data) ? (llm as any).data : llm;
    const summary = result?.summary || '';
    const keyPoints = Array.isArray(result?.key_points) ? result.key_points : [];
    const decisions = Array.isArray(result?.decisions) ? result.decisions : [];
    const followUps = Array.isArray(result?.follow_ups) ? result.follow_ups : [];
    const rawActions = Array.isArray(result?.action_items) ? result.action_items : [];
    const actionItems = rawActions.map((a: any) => ({
      text: String(a?.text || '').trim(),
      assignee: a?.assignee ? String(a.assignee) : '',
      due_date: a?.due_date || null,
      completed: false
    })).filter((a: any) => a.text);

    const updated = await base44.entities.Meeting.update(meetingId, {
      transcript,
      summary,
      key_points: keyPoints,
      decisions,
      action_items: actionItems,
      follow_ups: followUps,
      ai_processed: true,
      ai_processed_at: new Date().toISOString()
    });

    return Response.json({
      ok: true,
      meeting: updated,
      summary,
      key_points: keyPoints,
      decisions,
      action_items: actionItems,
      follow_ups: followUps
    });
  } catch (error) {
    return Response.json({ error: error?.message || 'Unknown error' }, { status: 500 });
  }
}