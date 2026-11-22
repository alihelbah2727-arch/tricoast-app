import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import Stripe from 'npm:stripe@14.21.0';

Deno.serve(async (req) => {
  try {
    const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY'));

    const setupIntent = await stripe.setupIntents.create({
      usage: 'off_session',
    });

    return Response.json({ client_secret: setupIntent.client_secret });
  } catch (error) {
    console.error('createSetupIntent error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});