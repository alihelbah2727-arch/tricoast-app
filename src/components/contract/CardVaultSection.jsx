import React, { useState, useEffect } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { base44 } from '@/api/base44Client';
import { ShieldCheck, CreditCard, CheckCircle2, Loader2, Lock } from 'lucide-react';



function CardForm({ quoteId, onSaved }) {
  const stripe = useStripe();
  const elements = useElements();
  const [cardholderName, setCardholderName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [cardInfo, setCardInfo] = useState(null);

  const handleSave = async () => {
    if (!stripe || !elements) {
      console.error('Stripe or elements not initialized');
      return;
    }
    if (!cardholderName.trim()) { setError('Please enter the cardholder name.'); return; }
    setError('');
    setSaving(true);

    try {
      // Create a SetupIntent client_secret from backend
      console.log('Creating SetupIntent...');
      const siRes = await base44.functions.invoke('createSetupIntent', {});
      const clientSecret = siRes.data?.client_secret;
      console.log('SetupIntent response:', siRes.data);
      if (!clientSecret) { setError('Unable to initialize secure card entry. Please try again.'); setSaving(false); return; }

      // Confirm the SetupIntent with the card element
      console.log('Confirming card setup...');
      const result = await stripe.confirmCardSetup(clientSecret, {
        payment_method: {
          card: elements.getElement(CardElement),
          billing_details: { name: cardholderName.trim() },
        },
      });

      console.log('Card setup result:', result);

      if (result.error) {
        setError(result.error.message);
        setSaving(false);
        return;
      }

      // Send only the PaymentMethod ID to our backend — never the raw card number
      console.log('Saving card to vault...', {
        quote_id: quoteId,
        payment_method_id: result.setupIntent?.payment_method,
        cardholder_name: cardholderName.trim(),
      });
      const saveRes = await base44.functions.invoke('saveCardToVault', {
        quote_id: quoteId,
        payment_method_id: result.setupIntent?.payment_method,
        cardholder_name: cardholderName.trim(),
      });

      console.log('Vault save response:', saveRes.data);

      if (saveRes.data?.success) {
        setCardInfo({ last4: saveRes.data.card_last4, brand: saveRes.data.card_brand });
        setSaved(true);
        onSaved && onSaved();
      } else {
        setError(saveRes.data?.error || 'Failed to save card. Please try again.');
      }
    } catch (err) {
      console.error('Card save error:', err);
      setError(err.message || 'An unexpected error occurred');
    }
    setSaving(false);
  };

  if (saved && cardInfo) {
    return (
      <div className="flex items-center gap-3 p-4 bg-green-50 border border-green-200 rounded-lg">
        <CheckCircle2 className="w-5 h-5 text-green-600 shrink-0" />
        <div>
          <p className="text-sm font-semibold text-green-800">Card saved securely</p>
          <p className="text-xs text-green-700 capitalize">{cardInfo.brand} ending in {cardInfo.last4}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <label className="text-xs text-gray-500 block mb-1">Cardholder Name</label>
        <input
          type="text"
          value={cardholderName}
          onChange={e => setCardholderName(e.target.value)}
          placeholder="Name as it appears on card"
          className="border border-gray-300 rounded px-3 py-1.5 text-sm w-full max-w-sm"
        />
      </div>
      <div>
        <label className="text-xs text-gray-500 block mb-1">Card Details</label>
        <div className="border border-gray-300 rounded px-3 py-3 bg-white max-w-sm">
          <CardElement
            options={{
              style: {
                base: { fontSize: '14px', color: '#1a1a1a', '::placeholder': { color: '#9ca3af' } },
                invalid: { color: '#ef4444' },
              },
              hidePostalCode: true,
            }}
          />
        </div>
      </div>
      {error && <p className="text-red-500 text-xs">{error}</p>}
      <button
        onClick={handleSave}
        disabled={saving || !stripe}
        className="flex items-center gap-2 px-5 py-2 bg-blue-600 text-white text-sm rounded-lg font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
      >
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
        {saving ? 'Saving securely...' : 'Save Card Securely'}
      </button>
    </div>
  );
}

export default function CardVaultSection({ quoteId, disabled }) {
  const [publishableKey, setPublishableKey] = useState(null);
  const [stripeInstance, setStripeInstance] = useState(null);
  const [cardSaved, setCardSaved] = useState(false);
  const [skipped, setSkipped] = useState(false);

  useEffect(() => {
    base44.functions.invoke('getStripePublishableKey', {})
      .then(res => {
        const key = res.data?.publishable_key;
        console.log('Stripe key fetched:', key ? '***' + key.slice(-4) : 'none');
        if (key) {
          loadStripe(key).then(setStripeInstance);
          setPublishableKey(key);
        } else {
          console.error('No publishable key returned from backend');
        }
      })
      .catch(err => {
        console.error('Failed to fetch Stripe publishable key:', err);
      });
  }, []);

  if (skipped || cardSaved) return null;

  return (
    <div className={`bg-white rounded-xl shadow p-6 transition-opacity ${disabled ? 'opacity-40 pointer-events-none select-none' : ''}`}>
      <div className="flex items-center justify-between border-b pb-3 mb-4">
        <div className="flex items-center gap-2">
          <CreditCard className="w-5 h-5 text-blue-600" />
          <div className="text-sm font-bold text-gray-700 uppercase tracking-wide">Secure Card Details</div>
        </div>
        <div className="flex items-center gap-1 text-xs text-gray-400">
          <ShieldCheck className="w-3.5 h-3.5 text-green-500" />
          <span>Encrypted by Stripe</span>
        </div>
      </div>

      <p className="text-xs text-gray-500 mb-4 leading-relaxed">
        To secure your payment schedule, please provide your credit or debit card details below. Your card information is encrypted end-to-end by Stripe and is <strong>never stored on our servers</strong>. Only authorized finance staff can reference this payment method.
      </p>

      {stripeInstance ? (
        <Elements stripe={stripeInstance}>
          <CardForm quoteId={quoteId} onSaved={() => setCardSaved(true)} />
        </Elements>
      ) : (
        <div className="flex items-center gap-2 text-sm text-gray-400 py-4">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading secure payment form...</span>
        </div>
      )}

      <button
        onClick={() => setSkipped(true)}
        className="mt-4 text-xs text-gray-400 underline hover:text-gray-600"
      >
        I'll provide payment details later
      </button>
    </div>
  );
}