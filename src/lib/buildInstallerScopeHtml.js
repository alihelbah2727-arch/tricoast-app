import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';
import { scopePricingOptions } from '@/lib/installerPricingModes';
import { tradeItemsFor, generalLabourScopeOfWork } from '@/lib/installerScopeItems';
import { applyInstallerScopePricing } from '@/lib/installerScopePricing';

/**
 * The installer's trade scope document, built once so the preview and the PDF
 * that is emailed to the installer are the same document.
 *
 * Pricing follows the installer's own document: the pay set for this installer
 * on a line wins, the subcontractor's edited line price applies where there is
 * none, and once pay exists on the trade a line with neither carries no amount.
 *
 * `lineItemIds` limits the document to the lines this installer is assigned;
 * empty means the trade's whole scope.
 */
export function buildInstallerScopeHtml({
  quote,
  serviceLines = [],
  trade,
  options,
  installerName = '',
  lineItemIds = [],
  priceOverrides = [],
  payAllocations = [],
}) {
  if (!quote || !trade) return '';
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
}