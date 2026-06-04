import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import Stripe from 'npm:stripe@14.21.0';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { quote_id, payment_method_id, cardholder_name } = await req.json();

    if (!quote_id || !payment_method_id) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY'));

    // Retrieve payment method from Stripe to get card details
    const paymentMethod = await stripe.paymentMethods.retrieve(payment_method_id);
    const card = paymentMethod.card;

    if (!card) {
      return Response.json({ error: 'Invalid payment method — no card found' }, { status: 400 });
    }

    // Store only safe, tokenized reference — never the real card number
    const vault = await base44.asServiceRole.entities.CustomerCardVault.create({
      quote_id,
      stripe_payment_method_id: payment_method_id,
      card_last4: card.last4,
      card_brand: card.brand,
      card_exp_month: card.exp_month,
      card_exp_year: card.exp_year,
      cardholder_name: cardholder_name || '',
      submitted_at: new Date().toISOString(),
    });

    // Also fetch quote number + customer name for snapshot
    try {
      const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quote_id });
      if (quotes && quotes.length > 0) {
        const q = quotes[0];
        await base44.asServiceRole.entities.CustomerCardVault.update(vault.id, {
          quote_number: q.quote_number || '',
          customer_name: q.customer_name || '',
        });
        console.log(`Updated vault record with quote_number: ${q.quote_number}, customer_name: ${q.customer_name}`);
      }
    } catch (e) {
      console.log('Could not fetch quote for snapshot:', e.message);
    }

    console.log(`Card vaulted for quote ${quote_id}: ${card.brand} ending ${card.last4}`);

    return Response.json({
      success: true,
      card_last4: card.last4,
      card_brand: card.brand,
    });
  } catch (error) {
    console.error('saveCardToVault error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});