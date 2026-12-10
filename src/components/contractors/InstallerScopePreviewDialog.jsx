import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';
import { scopePricingOptions, pricingOptionsLabel } from '@/lib/installerPricingModes';
import { tradeItemsFor, generalLabourScopeOfWork } from '@/lib/installerScopeItems';
import { applyInstallerScopePricing } from '@/lib/installerScopePricing';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Printer, Loader2, Mail } from 'lucide-react';

/**
 * Shows the exact installer scope document that is about to be sent, priced the
 * same way the installer's own link is: the pay set for this installer on a line
 * wins, the subcontractor's edited line price applies where there is none, and
 * once pay exists on the trade a line with neither carries no amount.
 *
 * `lineItemIds` limits the document to the lines this installer is assigned;
 * empty means the trade's whole scope.
 */
export default function InstallerScopePreviewDialog({
  open,
  onClose,
  quote,
  trade,
  options,
  installerName,
  lineItemIds = [],
  priceOverrides = [],
  onEmail = null,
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
    const lines = lineItemIds.length
      ? (serviceLines || []).filter(s => lineItemIds.includes(s.id))
      : (serviceLines || []);
    const items = applyInstallerScopePricing(tradeItemsFor(lines, trade), trade, {
      allocations: payAllocations,
      overrides: priceOverrides,
      installerName,
    });
    return buildTradeScopeHtml(quote, items, trade, {
      ...pricing,
      // The job's whole General Labour scope of work, not just this installer's
      // assigned lines.
      generalLabourItems: pricing.includeGeneralLabour ? generalLabourScopeOfWork(serviceLines) : [],
      mgmtFeeEnabled: quote.management_fee_enabled ?? false,
      contractor: installerName ? { name: installerName, email: '', phone: '' } : null,
      // Installer documents are always priced line by line.
      totalOverride: null,
    });
  }, [open, quote, trade, options, installerName, serviceLines, isLoading, payAllocations, lineItemIds, priceOverrides]);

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
          {lineItemIds.length ? ` · ${lineItemIds.length} line item${lineItemIds.length !== 1 ? 's' : ''}` : ''}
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
          {onEmail && (
            <Button size="sm" className="gap-1.5" onClick={onEmail}>
              <Mail className="w-3.5 h-3.5" /> Email to installer
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}