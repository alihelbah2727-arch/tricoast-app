import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

// Returns rep-level config fields (service price adjustment %, quote-approval
// requirement, custom-item approval bypass, commission rate) for a given email.
// Runs as the service role so it bypasses User RLS — the browser's user-context
// User.filter can be RLS-blocked or strip undeclared custom fields, which left
// salesRepPriceAdjustment always 0 in the Quote Builder.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { email } = await req.json();
    if (!email) return Response.json({ error: 'email is required' }, { status: 400 });

    const users = await base44.asServiceRole.entities.User.filter({ email });
    const u = users[0];
    if (!u) return Response.json({ found: false });

    return Response.json({
      found: true,
      service_price_adjustment_pct: u.service_price_adjustment_pct ?? 0,
      requires_quote_approval: !!u.requires_quote_approval,
      can_bypass_custom_approval: !!u.can_bypass_custom_approval,
      commission_rate: u.commission_rate ?? null,
    });
  } catch (error) {
    console.error('getRepConfig error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});