import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { quote_id, quote_number, action, session_id, view_start, view_end, viewer_name, viewer_email, view_type } = await req.json();

    if (!quote_id) {
      return Response.json({ error: 'quote_id is required' }, { status: 400 });
    }

    // Try to get authenticated user — but don't require it (public customers are unauthenticated)
    let user = null;
    try { user = await base44.auth.me(); } catch (_) {}

    const resolvedViewerEmail = viewer_email || user?.email || 'anonymous';
    const resolvedViewerName = viewer_name || user?.full_name || user?.email || 'Customer';

    if ((action === 'end' || action === 'heartbeat') && session_id) {
      const records = await base44.asServiceRole.entities.QuoteView.filter({ session_id });
      if (records.length > 0) {
        const record = records[0];
        const start = new Date(record.view_start || view_start);
        const end = new Date(view_end || new Date().toISOString());
        const rawDuration = Math.round((end - start) / 1000);
        // Cap at 30 minutes (1800s) — anything longer is likely a stale tab, not real engagement
        const duration_seconds = Math.max(0, Math.min(rawDuration, 1800));
        await base44.asServiceRole.entities.QuoteView.update(record.id, {
          view_end: end.toISOString(),
          duration_seconds,
        });
      }
      return Response.json({ success: true });
    }

    // action = 'start' or legacy — create a new record
    await base44.asServiceRole.entities.QuoteView.create({
      quote_id,
      quote_number: quote_number || '',
      viewer_email: resolvedViewerEmail,
      viewer_name: resolvedViewerName,
      session_id: session_id || null,
      view_start: view_start || new Date().toISOString(),
      view_type: view_type === 'contract' ? 'contract' : 'quote',
    });

    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});