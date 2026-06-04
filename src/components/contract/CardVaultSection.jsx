import React, { useState, useEffect, useRef } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { base44 } from '@/api/base44Client';
import { Loader2, ShieldCheck, CreditCard, CheckCircle2 } from 'lucide-react';

function CardForm({ quoteId, onSuccess }) {
  const stripe = useStripe();
  const elements = useElements();
  const [cardholderName, setCardholderName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [clientSecret, setClientSecret] = useState(null);

  useEffect(() => {
    base44.functions.invoke('createSetupIntent', {}).then(res => {
      setClientSecret(res.data?.client_secret || null);
    });
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!stripe || !elements || !clientSecret) return;
    setError('');
    setLoading(true);

    const cardElement = elements.getElement(CardElement);
    const { setupIntent, error: stripeError } = await stripe.confirmCardSetup(clientSecret, {
      payment_method: {
        card: cardElement,
        billing_details: { name: cardholderName },
      },
    });

    if (stripeError) {
      setError(stripeError.message);
      setLoading(false);
      return;
    }

    const res = await base44.functions.invoke('saveCardToVault', {
      quote_id: quoteId,
      payment_method_id: setupIntent.payment_method,
      cardholder_name: cardholderName,
    });

    if (res.data?.success) {
      onSuccess({ last4: res.data.card_last4, brand: res.data.card_brand });
    } else {
      setError(res.data?.error || 'Failed to save card. Please try again.');
    }
    setLoading(false);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="text-xs text-gray-500 block mb-1">Cardholder Name</label>
        <input
          type="text"
          value={cardholderName}
          onChange={e => setCardholderName(e.target.value)}
          placeholder="Name as it appears on card"
          required
          className="border border-gray-300 rounded px-3 py-2 text-sm w-full"
        />
      </div>
      <div>
        <label className="text-xs text-gray-500 block mb-1">Card Details</label>
        <div className="border border-gray-300 rounded px-3 py-2.5 bg-white">
          <CardElement options={{
            style: {
              base: { fontSize: '15px', color: '#111', '::placeholder': { color: '#aaa' } },
              invalid: { color: '#ef4444' },
            }
          }} />
        </div>
      </div>
      {error && <p className="text-red-500 text-sm">{error}</p>}
      <button
        type="submit"
        disabled={loading || !stripe || !clientSecret}
        className="w-full py-2.5 bg-orange-500 text-white rounded-lg font-semibold text-sm hover:bg-orange-600 disabled:opacity-50 flex items-center justify-center gap-2"
      >
        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
        {loading ? 'Securing Card...' : 'Securely Save Card Details'}
      </button>
    </form>
  );
}

export default function CardVaultSection({ quoteId, disabled }) {
  const [saved, setSaved] = useState(null);
  const [stripePromise, setStripePromise] = useState(null);
  const [loadingStripe, setLoadingStripe] = useState(true);
  const fetchedRef = useRef(false);

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    base44.functions.invoke('getStripePublishableKey', {})
      .then(res => {
        const pk = res.data?.publishable_key;
        // Only call loadStripe when we have a valid non-empty key string
        if (pk && typeof pk === 'string' && pk.length > 0) {
          setStripePromise(loadStripe(pk));
        }
      })
      .catch(() => {})
      .finally(() => setLoadingStripe(false));
  }, []);

  if (saved) {
    return (
      <div className="flex items-center gap-3 p-4 bg-green-50 border border-green-200 rounded-xl">
        <CheckCircle2 className="w-6 h-6 text-green-600 shrink-0" />
        <div>
          <div className="font-semibold text-green-800 text-sm">Card Saved Securely</div>
          <div className="text-xs text-green-600 mt-0.5">
            {saved.brand?.charAt(0).toUpperCase() + saved.brand?.slice(1)} ending in {saved.last4} — stored securely via Stripe. Only Finance &amp; Admin can access this.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`bg-white rounded-xl shadow p-6 transition-opacity ${disabled ? 'opacity-40 pointer-events-none select-none' : ''}`}>
      <div className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-1 flex items-center gap-2">
        <CreditCard className="w-4 h-4 text-orange-500" />
        Payment Method (Optional)
      </div>
      <p className="text-xs text-gray-400 mb-4">
        Your card details are encrypted and handled securely by Stripe. They will never be stored on our servers.
        Only Finance &amp; Admin staff can view saved card references.
      </p>

      {loadingStripe ? (
        <div className="flex items-center gap-2 text-sm text-gray-400 py-4">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading secure payment form...
        </div>
      ) : stripePromise ? (
        <Elements stripe={stripePromise}>
          <CardForm quoteId={quoteId} onSuccess={setSaved} />
        </Elements>
      ) : (
        <p className="text-sm text-gray-400">Payment form unavailable. You can provide card details later.</p>
      )}
    </div>
  );
}