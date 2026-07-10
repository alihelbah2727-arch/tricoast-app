import React, { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Crown, Check, Loader2, Shield, Zap, Film } from "lucide-react";
import { Button } from "@/components/ui/button";

const FEATURES_FREE = ["Accès limité au catalogue", "Qualité SD", "Avec publicités"];
const FEATURES_PREMIUM = ["Catalogue complet illimité", "Qualité HD & 4K", "Sans publicité", "Téléchargements offline", "Profils multiples", "Support prioritaire"];

export default function Subscribe() {
  const [loading, setLoading] = useState(false);
  const [subscription, setSubscription] = useState(null);
  const [checkingStatus, setCheckingStatus] = useState(true);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get("success") === "true") {
      // Payment succeeded — activate subscription
      activateSubscription();
    } else {
      base44.entities.Subscription.filter({ status: "active" }, "-created_date", 1)
        .then((data) => setSubscription(data[0] || null))
        .finally(() => setCheckingStatus(false));
    }
  }, []);

  const activateSubscription = async () => {
    // Check if already active
    const existing = await base44.entities.Subscription.filter({ status: "active" }, "-created_date", 1);
    if (existing.length === 0) {
      const expires = new Date();
      expires.setMonth(expires.getMonth() + 1);
      const sub = await base44.entities.Subscription.create({
        plan: "premium",
        status: "active",
        expires_at: expires.toISOString(),
      });
      setSubscription(sub);
    } else {
      setSubscription(existing[0]);
    }
    setCheckingStatus(false);
  };

  const handleCheckout = async () => {
    // Block if inside iframe (Base44 preview)
    if (window.self !== window.top) {
      alert("Le paiement n'est disponible que depuis l'application publiée.");
      return;
    }
    setLoading(true);
    try {
      const response = await base44.functions.invoke("createCheckout", {});
      if (response.data?.url) {
        window.location.href = response.data.url;
      } else {
        alert("Erreur lors de la création du paiement.");
      }
    } catch (e) {
      alert("Erreur: " + e.message);
    }
    setLoading(false);
  };

  if (checkingStatus) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-red-600" />
      </div>
    );
  }

  if (subscription) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="bg-card border border-yellow-500/30 rounded-2xl p-10 max-w-md w-full text-center">
          <Crown className="w-16 h-16 text-yellow-400 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-white font-heading mb-2">Vous êtes Premium !</h1>
          <p className="text-gray-400 mb-6">Profitez d'un accès illimité à tout le catalogue CinéStream.</p>
          <div className="space-y-2 text-left mb-6">
            {FEATURES_PREMIUM.map((f) => (
              <div key={f} className="flex items-center gap-2 text-sm text-gray-300">
                <Check className="w-4 h-4 text-green-400 flex-shrink-0" /> {f}
              </div>
            ))}
          </div>
          <Button onClick={() => window.location.href = "/"} className="w-full bg-red-600 hover:bg-red-700 text-white">
            Retour à l'accueil
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-24 pb-16 px-4">
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-white font-heading mb-3">Choisissez votre plan</h1>
          <p className="text-gray-400 text-lg">Débloquez l'expérience cinéma complète</p>
        </div>

        <div className="grid md:grid-cols-2 gap-6 max-w-3xl mx-auto">
          {/* Free */}
          <div className="bg-card border border-border rounded-2xl p-8">
            <div className="mb-6">
              <Film className="w-8 h-8 text-gray-400 mb-3" />
              <h2 className="text-xl font-bold text-white mb-1">Gratuit</h2>
              <div className="text-3xl font-bold text-white">0€<span className="text-gray-400 text-base font-normal">/mois</span></div>
            </div>
            <div className="space-y-3 mb-8">
              {FEATURES_FREE.map((f) => (
                <div key={f} className="flex items-center gap-2 text-sm text-gray-400">
                  <Check className="w-4 h-4 text-gray-500 flex-shrink-0" /> {f}
                </div>
              ))}
            </div>
            <Button variant="outline" className="w-full border-white/20 text-white" disabled>
              Plan actuel
            </Button>
          </div>

          {/* Premium */}
          <div className="bg-gradient-to-br from-red-950/60 to-card border-2 border-red-600 rounded-2xl p-8 relative overflow-hidden">
            <div className="absolute top-4 right-4 bg-red-600 text-white text-xs font-bold px-2 py-1 rounded">
              POPULAIRE
            </div>
            <div className="mb-6">
              <Crown className="w-8 h-8 text-yellow-400 mb-3" />
              <h2 className="text-xl font-bold text-white mb-1">Premium</h2>
              <div className="text-3xl font-bold text-white">9,99€<span className="text-gray-400 text-base font-normal">/mois</span></div>
            </div>
            <div className="space-y-3 mb-8">
              {FEATURES_PREMIUM.map((f) => (
                <div key={f} className="flex items-center gap-2 text-sm text-gray-300">
                  <Check className="w-4 h-4 text-green-400 flex-shrink-0" /> {f}
                </div>
              ))}
            </div>
            <Button
              onClick={handleCheckout}
              disabled={loading}
              className="w-full bg-red-600 hover:bg-red-700 text-white font-semibold gap-2"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
              {loading ? "Chargement..." : "Commencer Premium"}
            </Button>
            <div className="flex items-center justify-center gap-1 mt-3 text-gray-500 text-xs">
              <Shield className="w-3 h-3" /> Paiement sécurisé via Stripe
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}