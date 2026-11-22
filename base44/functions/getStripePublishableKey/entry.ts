import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const publishableKey = Deno.env.get('STRIPE_PUBLISHABLE_KEY');
    
    if (!publishableKey) {
      console.error('STRIPE_PUBLISHABLE_KEY is not set');
      return Response.json({ error: 'Stripe not configured' }, { status: 500 });
    }
    
    return Response.json({ publishable_key: publishableKey });
  } catch (error) {
    console.error('Error in getStripePublishableKey:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});