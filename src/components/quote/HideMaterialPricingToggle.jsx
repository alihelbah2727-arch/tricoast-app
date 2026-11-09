import React from 'react';
import { EyeOff } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';

const currency = (n) => `$${(Number(n) || 0).toFixed(2)}`;

// Send-time choice: keep material allowance / unit prices off the customer's
// quote. Shows a live sample of the material list exactly as the customer will
// receive it, so the consultant sees the difference before sending.
export default function HideMaterialPricingToggle({ hideMaterialPricing, onChange, materials = [] }) {
  const sample = (materials || [])
    .filter((m) => m.material && !m.is_optional && m.source !== 'AFS Archive')
    .slice(0, 3);

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <EyeOff className="w-4 h-4 text-amber-700" />
          <Label htmlFor="hide-material-pricing" className="text-sm font-medium cursor-pointer">
            Hide material allowances &amp; unit prices
          </Label>
        </div>
        <Switch id="hide-material-pricing" checked={hideMaterialPricing} onCheckedChange={onChange} />
      </div>
      <p className="text-[11px] text-muted-foreground">
        {hideMaterialPricing
          ? 'The customer sees the materials by name only — no allowance, unit price or material totals.'
          : 'The customer sees each material with its allowance / unit price and total.'}{' '}
        Quote totals are unaffected.
      </p>
      {sample.length > 0 && (
        <div className="rounded-md border border-amber-200/70 bg-white/70 px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">Customer will see</div>
          <ul className="space-y-0.5">
            {sample.map((m, i) => {
              const unitPrice = (m.unit_price || 0) !== 0 ? m.unit_price : (m.material_allowance || 0);
              const total = unitPrice * (m.quantity || 1);
              const kind = (m.unit_price || 0) > 0 ? 'unit price' : (m.unit_price || 0) < 0 ? 'credit' : 'allowance';
              return (
                <li key={i} className="text-[11px] text-slate-700">
                  {m.material}
                  {!hideMaterialPricing && unitPrice !== 0 && (
                    <span className="text-slate-500"> — {kind} {currency(total)}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}