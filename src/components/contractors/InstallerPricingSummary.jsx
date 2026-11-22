import React from 'react';
import { DollarSign } from 'lucide-react';
import { useTradeInstallerPricing } from '@/lib/useTradeInstallerPricing';
import { contractorPricingOptionsLabel } from '@/lib/installerPricingModes';

/**
 * Shows the subcontractor the pricing treatment scheduling set for each trade
 * they are assigned on this job. Renders nothing until scheduling has picked one.
 */
export default function InstallerPricingSummary({ quote, assignedTrades = [] }) {
  const { byTrade } = useTradeInstallerPricing(quote?.id);

  const rows = assignedTrades
    .map(trade => ({ trade, record: byTrade[trade] }))
    .filter(r => r.record?.pricing_options?.length || r.record?.pricing_mode);

  if (rows.length === 0) return null;

  return (
    <div className="border-t">
      <div className="px-5 py-3 space-y-1.5">
        <div className="flex items-center gap-2">
          <DollarSign className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-foreground">Installer Pricing</span>
        </div>
        <p className="text-xs text-muted-foreground">
          Set by scheduling. It is applied by default when you share the trade scope with an installer.
        </p>
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {rows.map(({ trade, record }) => (
            <span
              key={trade}
              className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/5 px-2.5 py-1 text-[11px] font-medium text-primary"
            >
              {trade}: {contractorPricingOptionsLabel(record.pricing_options || record.pricing_mode)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}