import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// deno-lint-ignore no-undef
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { accessToken, connectionConfig } = await base44.asServiceRole.connectors.getCurrentAppUserConnection('69fe47d47271a0db3c7ddfda');

    // Calculate date range: 3 months past to 6 months future
    const now = new Date();
    const startDate = new Date(now.getFullYear(), now.getMonth() - 3, 1);
    const endDate = new Date(now.getFullYear(), now.getMonth() + 7, 0);

    const filter = `start/dateTime ge '${startDate.toISOString()}' and end/dateTime le '${endDate.toISOString()}'`;

    const res = await fetch('https://graph.microsoft.com/v1.0/me/calendarview', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        startDateTime: startDate.toISOString(),
        endDateTime: endDate.toISOString(),
      }),
    });

    if (!res.ok) {
      const error = await res.text();
      return Response.json({ error: 'Failed to fetch calendar events', details: error }, { status: 500 });
    }

    const data = await res.json();
    const events = (data.value || []).map(event => ({
      id: event.id,
      title: event.subject,
      start: event.start.dateTime,
      end: event.end.dateTime,
      isAllDay: event.isAllDay,
      isOnlineMeeting: event.isOnlineMeeting,
      organizer: event.organizer?.emailAddress?.address,
      type: 'outlook_event',
    }));

    return Response.json({ events });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});