import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';
import { scopePricingOptions, pricingOptionsLabel } from '@/lib/installerPricingModes';
import { tradeItemsFor, generalLabourScopeItems } from '@/lib/installerScopeItems';
import { applyInstallerPayToItems } from '@/lib/installerScopePricing';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Printer, Loader2 } from 'lucide-react';

/**
 * Shows the exact installer scope document a subcontractor is about to send,
 * rendered with the pricing options scheduling selected for that trade.
 */
export default function InstallerScopePreviewDialog({
  open,
  onClose,
  quote,
  trade,
  options,
  installerName,
}) {
  const { data: serviceLines = [], isLoading } = useQuery({
    queryKey: ['installer-scope-preview-lines', quote?.id],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: quote.id }),
    enabled: !!open && !!quote?.id,
    staleTime: 60000,
  });

  // What the subcontractor set this installer's pay at on each line — the
  // document shows those amounts, never the trade's whole payout.
  const { data: payAllocations = [] } = useQuery({
    queryKey: ['installer-pay-allocations', quote?.id, trade, installerName],
    queryFn: () => base44.entities.InstallerPayAllocation.filter({ quote_id: quote.id, trade }, null, 500),
    enabled: !!open && !!quote?.id && !!trade,
    staleTime: 15000,
  });

  const html = useMemo(() => {
    if (!open || !quote || isLoading) return '';
    const pricing = scopePricingOptions(options);
    const items = applyInstallerPayToItems(tradeItemsFor(serviceLines, trade), trade, payAllocations, installerName);
    return buildTradeScopeHtml(quote, items, trade, {
      ...pricing,
      generalLabourItems: scopePricingOptions(options).includeGeneralLabour
        ? generalLabourScopeItems(serviceLines, trade)
        : [],
      mgmtFeeEnabled: quote.management_fee_enabled ?? false,
      contractor: installerName ? { name: installerName, email: '', phone: '' } : null,
    });
  }, [open, quote, trade, options, installerName, serviceLines, isLoading, payAllocations]);

  const handlePrint = () => {
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
  };

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose?.()}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-sm">Preview – {trade} scope</DialogTitle>
        </DialogHeader>

        <p className="text-xs text-muted-foreground -mt-1">
          {pricingOptionsLabel(options)}
          {installerName ? ` · for ${installerName}` : ''}
        </p>

        <div className="flex-1 rounded-lg border overflow-hidden" style={{ minHeight: '60vh' }}>
          {isLoading ? (
            <div className="h-full flex items-center justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            </div>
          ) : (
            <iframe
              srcDoc={html}
              title={`${trade} scope preview`}
              className="w-full h-full"
              style={{ minHeight: '60vh' }}
            />
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={onClose}>Close</Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={handlePrint} disabled={!html}>
            <Printer className="w-3.5 h-3.5" /> Print
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}