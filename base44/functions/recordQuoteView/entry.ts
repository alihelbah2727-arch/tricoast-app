import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { quote_id, quote_number, action, session_id, view_start, view_end } = await req.json();
  if (!quote_id) {
    return Response.json({ error: 'quote_id is required' }, { status: 400 });
  }

  // action = 'start' | 'end' | undefined (legacy — creates a record without timing)
  if (action === 'end' && session_id) {
    // Find and update the existing session record
    const records = await base44.asServiceRole.entities.QuoteView.filter({ session_id });
    if (records.length > 0) {
      const record = records[0];
      const start = new Date(record.view_start || view_start);
      const end = new Date(view_end || new Date().toISOString());
      const duration_seconds = Math.round((end - start) / 1000);
      await base44.asServiceRole.entities.QuoteView.update(record.id, {
        view_end: end.toISOString(),
        duration_seconds: duration_seconds > 0 ? duration_seconds : 0,
      });
    }
    return Response.json({ success: true });
  }

  // action = 'start' or legacy call — create a new record
  await base44.asServiceRole.entities.QuoteView.create({
    quote_id,
    quote_number: quote_number || '',
    viewer_email: user.email,
    viewer_name: user.full_name || user.email,
    session_id: session_id || null,
    view_start: view_start || new Date().toISOString(),
  });

  return Response.json({ success: true });
});