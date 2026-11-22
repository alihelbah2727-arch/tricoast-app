import React from 'react';
import { ShieldCheck, ShieldAlert, Lock, Unlock, CircleDot } from 'lucide-react';

/**
 * Visual indicator showing the verification + unlock status of P1/P2/P3 payments.
 * Shown on sold jobs so consultants can see at a glance which payments are
 * verified (and therefore which commission installments are unlocked for billing).
 *
 * @param {object} report - the QuoteReport record for this quote
 * @param {object} parentReport - for an add-on (child) quote, the parent job's
 *   QuoteReport. The add-on is paid through the parent's add-on payment, so its
 *   own report never carries a verified P1.
 */
export default function PaymentVerificationBanner({ report, parentReport }) {
  if (!report) return null;

  const addonCoveredByParent =
    parentReport?.addon_payment_verified === true || parentReport?.payment_1_verified === true;

  const payments = [
    {
      num: 1,
      label: 'P1',
      amount: report.payment_1_amount || 0,
      verified: report.payment_1_verified === true || addonCoveredByParent,
      date: report.payment_1_date || (addonCoveredByParent ? parentReport?.addon_payment_date : null),
      viaParent: addonCoveredByParent && report.payment_1_verified !== true,
    },
    { num: 2, label: 'P2', amount: report.payment_2_amount || 0, verified: report.payment_2_verified === true, date: report.payment_2_date },
    { num: 3, label: 'P3', amount: report.payment_3_amount || 0, verified: report.payment_3_verified === true, date: report.payment_3_date },
  ];

  // Only render if at least one payment amount is set
  const hasPayments = payments.some(p => p.amount > 0);
  if (!hasPayments) return null;

  const verifiedCount = payments.filter(p => p.verified).length;
  const allVerified = verifiedCount === payments.filter(p => p.amount > 0).length;

  const fmt = (v) => (v || 0).toLocaleString('en-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: 0, maximumFractionDigits: 0 });

  return (
    <div className={`mb-4 rounded-xl border px-4 py-3 ${allVerified ? 'border-emerald-300 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}>
      <div className="flex items-center gap-2 mb-2">
        {allVerified ? (
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
        ) : (
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
        )}
        <span className={`text-sm font-semibold ${allVerified ? 'text-emerald-800' : 'text-amber-800'}`}>
          Payment Verification
        </span>
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${allVerified ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
          {verifiedCount} of {payments.filter(p => p.amount > 0).length} verified
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {payments.map(p => {
          if (p.amount === 0) return null;
          const verified = p.verified;
          return (
            <div
              key={p.num}
              className={`flex items-center gap-2 rounded-lg px-3 py-2 border text-sm ${
                verified
                  ? 'bg-emerald-100 border-emerald-200 text-emerald-800'
                  : 'bg-white border-amber-200 text-amber-700'
              }`}
            >
              <span className="font-bold">{p.label}</span>
              <span className="text-muted-foreground">{fmt(p.amount)}</span>
              {verified ? (
                <>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <Unlock className="w-3.5 h-3.5" /> Verified
                  </span>
                  {p.date && <span className="text-[11px] text-emerald-600">{p.date}</span>}
                  {p.viaParent && (
                    <span className="text-[11px] text-emerald-600">add-on payment on parent job</span>
                  )}
                </>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
                  <Lock className="w-3.5 h-3.5" /> Awaiting verification
                </span>
              )}
            </div>
          );
        })}
      </div>
      <p className={`mt-2 text-xs ${allVerified ? 'text-emerald-700' : 'text-amber-700'}`}>
        {allVerified
          ? 'All payments verified — commission installments are unlocked. You can bill the office from your Commission Tracker.'
          : 'Commission for unverified payments is locked until finance verifies the payment.'}
      </p>
    </div>
  );
}