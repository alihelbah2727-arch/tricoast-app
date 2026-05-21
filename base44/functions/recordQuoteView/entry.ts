import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me();
  if (!user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { quote_id, quote_number } = await req.json();
  if (!quote_id) {
    return Response.json({ error: 'quote_id is required' }, { status: 400 });
  }

  await base44.asServiceRole.entities.QuoteView.create({
    quote_id,
    quote_number: quote_number || '',
    viewer_email: user.email,
    viewer_name: user.full_name || user.email,
  });

  return Response.json({ success: true });
});