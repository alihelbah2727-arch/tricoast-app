import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { normalizePricingOptions, primaryPricingMode } from '@/lib/installerPricingModes';

/**
 * The pricing treatment scheduling saved for each trade of a job.
 * One TradeInstallerPricing record per job + trade; `saveMode` updates the
 * existing record instead of piling up duplicates.
 */
export function useTradeInstallerPricing(quoteId, { enabled = true } = {}) {
  const queryClient = useQueryClient();

  const { data: records = [] } = useQuery({
    queryKey: ['trade-installer-pricing', quoteId],
    queryFn: () => base44.entities.TradeInstallerPricing.filter({ quote_id: quoteId }),
    enabled: !!quoteId && enabled,
    staleTime: 30000,
  });

  const byTrade = useMemo(() => {
    const map = {};
    (records || []).forEach(r => { if (r.trade) map[r.trade] = r; });
    return map;
  }, [records]);

  const saveMode = async ({ quote, trade, subcontractorName, pricingOptions, user }) => {
    const existing = byTrade[trade];
    const options = normalizePricingOptions(pricingOptions);
    const payload = {
      quote_id: quoteId,
      quote_number: quote?.quote_number || '',
      customer_name: quote?.customer_name || '',
      trade,
      subcontractor_name: subcontractorName || '',
      pricing_options: options,
      pricing_mode: primaryPricingMode(options),
      set_by_email: user?.email || '',
      set_by_name: user?.full_name || '',
      set_at: new Date().toISOString(),
    };
    if (existing?.id) await base44.entities.TradeInstallerPricing.update(existing.id, payload);
    else await base44.entities.TradeInstallerPricing.create(payload);
    await queryClient.invalidateQueries({ queryKey: ['trade-installer-pricing', quoteId] });
  };

  return { byTrade, saveMode };
}