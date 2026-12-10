import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { X, HardHat, ChevronDown, ChevronRight, Loader2, UserCheck, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getScopeDesc } from '@/lib/getScopeDesc';
import { approvedInstallerPrice } from '@/lib/installerScopePricing';
import { generalLabourScopeItems } from '@/lib/installerScopeItems';
import { useTradeInstallerPricing } from '@/lib/useTradeInstallerPricing';
import { scopePricingOptions } from '@/lib/installerPricingModes';
import AssignInstallerLink from '@/components/subcontractor/AssignInstallerLink';
import ScopePriceInput from '@/components/subcontractor/ScopePriceInput';
import GeneralLabourPreviewDialog from '@/components/subcontractor/GeneralLabourPreviewDialog';
import InstallerPaySummary from '@/components/subcontractor/InstallerPaySummary';
import { toast } from 'sonner';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

const TRADE_COLORS = {
  Labour:     { bg: 'bg-red-50',     text: 'text-red-700',     border: 'border-red-200' },
  Plumbing:   { bg: 'bg-violet-50',  text: 'text-violet-700',  border: 'border-violet-200' },
  Electrical: { bg: 'bg-orange-50',  text: 'text-orange-700',  border: 'border-orange-200' },
  HVAC:       { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
};

const money = (val) => {
  const n = Number(val || 0);
  const body = Math.abs(n).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (n < 0 ? '-$' : '$') + body;
};

/** Same trade routing the Scheduling Hub's scope panel uses, so both group items identically. */
function belongsToTrade(s, trade) {
  if (s._afs_original_trade_prices) return s._afs_original_trade_prices[trade] !== undefined;
  if (s.assigned_scopes?.length > 0) return s.assigned_scopes.includes(trade);
  if ((s.scope_labour_prices?.[trade] || 0) > 0) return true;
  const cat = s.service_type || s.category || '';
  if (cat === trade) return true;
  if (trade === 'Labour') {
    const hasAnyPrice = TRADES.some(t => (s.scope_labour_prices?.[t] || 0) > 0);
    return !hasAnyPrice && !['Plumbing', 'Electrical', 'HVAC'].includes(cat);
  }
  return false;
}

function TradeCard({
  trade,
  items,
  showPrices = true,
  showLineAmounts = true,
  footer = null,
  installers = [],
  assignments = {},
  onAssignLine,
  linePrices = {},
  tradeTotals = {},
  onSaveLinePrice = null,
  onSaveTotal = null,
  showInstallerPay = false,
  payAllocations = {},
  onSavePay = null,
}) {
  const [expanded, setExpanded] = useState(false);
  const colors = TRADE_COLORS[trade];
  const rows = items.map((item, i) => {
    const qty = item.quantity || 1;
    // Only the installer price scheduling approved for this trade, never the
    // customer's quote price.
    const unit = linePrices[item.id] !== undefined
      ? linePrices[item.id]
      : approvedInstallerPrice(item, trade);
    return {
      key: item.id || `${trade}-${i}`,
      id: item.id || '',
      text: getScopeDesc(item, trade) || item.line_item_name || 'Scope item',
      qty,
      amount: unit * qty,
    };
  });
  const tradeTotal = tradeTotals[trade] !== undefined
    ? tradeTotals[trade]
    : rows.reduce((sum, r) => sum + r.amount, 0);
  const installerPay = rows.reduce((sum, r) => sum + Number(payAllocations[r.id] || 0), 0);

  return (
    <div className={`border rounded-xl bg-white shadow-sm overflow-hidden transition-all duration-200 ${expanded ? 'shadow-md' : ''}`}>
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center justify-between p-4 hover:bg-muted/20 transition-colors min-w-0 gap-2 text-left"
      >
        <div className="flex items-center gap-2 min-w-0 overflow-hidden">
          <span className={`px-2.5 py-1 rounded-md text-xs font-bold shrink-0 border ${colors.bg} ${colors.text} ${colors.border}`}>
            {trade}
          </span>
          <span className="text-xs text-muted-foreground shrink-0">
            {items.length} item{items.length !== 1 ? 's' : ''}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0 ml-1">
          {showPrices && (
            <span className="text-xs font-semibold text-foreground tabular-nums" title="Installer price approved by scheduling">
              {money(tradeTotal)}
            </span>
          )}
          {expanded
            ? <ChevronDown className="w-4 h-4 text-muted-foreground" />
            : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>

      {!expanded && (
        <div className="px-4 pb-3 border-t">
          <ul className="mt-2 space-y-1">
            {rows.slice(0, 3).map(r => (
              <li key={r.key} className="flex justify-between gap-2 text-xs min-w-0 overflow-hidden">
                <span className="text-muted-foreground truncate min-w-0">• {r.text}</span>
                <span className="shrink-0 text-muted-foreground flex items-center gap-2">
                  {r.qty > 1 && <span>×{r.qty}</span>}
                  {showPrices && showLineAmounts && r.amount !== 0 && (
                    <span className="tabular-nums">{money(r.amount)}</span>
                  )}
                </span>
              </li>
            ))}
            {rows.length > 3 && (
              <li className="text-xs text-muted-foreground/60">+{rows.length - 3} more — click to expand</li>
            )}
          </ul>
        </div>
      )}

      {expanded && (
        <div className="border-t bg-muted/10 p-4 space-y-2">
          <div className="grid grid-cols-12 gap-1 text-xs font-semibold text-muted-foreground px-1">
            <div className={showPrices && showLineAmounts ? 'col-span-8' : 'col-span-11'}>Description</div>
            <div className="col-span-1 text-center">Qty</div>
            {showPrices && showLineAmounts && <div className="col-span-3 text-right">Amount</div>}
          </div>
          {rows.map(r => (
            <div key={r.key} className="rounded-lg p-2 border bg-white border-border/50">
              <div className="grid grid-cols-12 gap-1 items-start">
                <p className={`${showPrices && showLineAmounts ? 'col-span-8' : 'col-span-11'} text-xs text-foreground leading-relaxed whitespace-pre-wrap break-words`}>{r.text}</p>
                <span className="col-span-1 text-center text-xs text-muted-foreground">{r.qty}</span>
                {showPrices && showLineAmounts && (
                  <div className="col-span-3 flex justify-end">
                    {onSaveLinePrice && r.id ? (
                      <ScopePriceInput
                        value={r.amount}
                        onSave={v => onSaveLinePrice(r.id, v, r.qty)}
                        title="Change the amount this line shows your installer. Clear it to go back to the approved price."
                        className={linePrices[r.id] !== undefined ? 'border-amber-400 text-amber-800 font-medium' : ''}
                      />
                    ) : (
                      <span className="text-right text-xs font-medium text-foreground tabular-nums">
                        {r.amount !== 0 ? money(r.amount) : '—'}
                      </span>
                    )}
                  </div>
                )}
              </div>
              {r.id && installers.length > 0 && (
                <div className="mt-1.5 flex items-center gap-1.5">
                  <UserCheck className="w-3 h-3 text-muted-foreground shrink-0" />
                  <select
                    value={assignments[r.id] || ''}
                    onChange={e => onAssignLine?.(r.id, e.target.value)}
                    className={`text-[11px] border rounded px-1.5 py-0.5 bg-white focus:outline-none focus:ring-1 focus:ring-ring ${assignments[r.id] ? 'border-emerald-300 text-emerald-800 font-medium' : 'border-input text-muted-foreground'}`}
                  >
                    <option value="">Assigned to —</option>
                    {installers.map(i => (
                      <option key={i.name} value={i.name}>{i.name}</option>
                    ))}
                  </select>
                </div>
              )}
              {showInstallerPay && r.id && assignments[r.id] && (
                <div className="mt-1 flex items-center gap-1.5 pl-4">
                  <span className="text-[11px] text-muted-foreground">
                    Pay to {assignments[r.id]}
                  </span>
                  <ScopePriceInput
                    value={payAllocations[r.id] ?? ''}
                    onSave={v => onSavePay?.(r.id, assignments[r.id], v)}
                    title="What this installer is paid for this line. Their scope link shows this amount, and it comes off the Labour total to give your balance."
                    className={payAllocations[r.id] !== undefined ? 'border-emerald-400 text-emerald-800 font-medium' : ''}
                  />
                </div>
              )}
            </div>
          ))}
          {showPrices && (
            <div className="flex items-center justify-between pt-1.5 border-t text-xs font-semibold text-foreground">
              <span>
                Installer price — {trade}
                {tradeTotals[trade] !== undefined && (
                  <span className="ml-1.5 text-[10px] font-medium text-amber-700">(edited)</span>
                )}
              </span>
              {onSaveTotal ? (
                <ScopePriceInput
                  value={tradeTotal}
                  onSave={onSaveTotal}
                  title="Change the total this trade shows your installer. Clear it to go back to the approved price."
                  className={tradeTotals[trade] !== undefined ? 'border-amber-400 text-amber-800 font-medium' : ''}
                />
              ) : (
                <span className="tabular-nums">{money(tradeTotal)}</span>
              )}
            </div>
          )}
          {showInstallerPay && (
            <InstallerPaySummary labourTotal={tradeTotal} installerPay={installerPay} />
          )}
        </div>
      )}

      {footer}
    </div>
  );
}

/**
 * The Subcontractor Hub's Scopes drawer — the same slide-over the Scheduling Hub
 * opens, showing this job's scope documents by trade, read only. Pricing on each
 * trade is the installer price scheduling approved for it.
 */
export default function SubcontractorScopeDrawer({ quote, assignedItems = [], contractorName, resolvedSubcontractor, onClose }) {
  const { data: panelData, isLoading } = useQuery({
    queryKey: ['scope-panel-data', quote.id],
    queryFn: async () => {
      const res = await base44.functions.invoke('getScopePanelData', { quoteId: quote.id });
      return res?.data;
    },
    refetchOnMount: 'always',
  });

  // The crew this company can hand a trade to.
  const installers = useMemo(() => {
    const list = [];
    if (resolvedSubcontractor?.installer_name) {
      list.push({
        name: resolvedSubcontractor.installer_name,
        trade: resolvedSubcontractor.installer_trade,
        phone: resolvedSubcontractor.installer_phone || '',
        email: resolvedSubcontractor.installer_email || '',
      });
    }
    (resolvedSubcontractor?.installers || []).forEach(i => {
      if (i.name && !list.find(x => x.name === i.name)) {
        list.push({ name: i.name, trade: i.trade, phone: i.phone || '', email: i.email || '' });
      }
    });
    return list;
  }, [resolvedSubcontractor]);

  // The scope links already handed out for this job, so an installer stays
  // assigned and the same link is reused rather than reissued.
  const { data: links = [], refetch: refetchLinks } = useQuery({
    queryKey: ['installer-scope-links', quote.id],
    queryFn: () => base44.entities.InstallerScopeLink.filter({ quote_id: quote.id }, '-created_date', 100),
    staleTime: 15000,
  });

  // Prices the subcontractor set for this job's lines (and per trade total), shown
  // to the installer in place of the approved installer price.
  const { data: priceOverrides = [], refetch: refetchPriceOverrides } = useQuery({
    queryKey: ['installer-scope-price-overrides', quote.id],
    queryFn: () => base44.entities.InstallerScopePriceOverride.filter({ quote_id: quote.id }, null, 500),
    staleTime: 15000,
  });

  const linePrices = useMemo(() => {
    const map = {};
    (priceOverrides || []).forEach(o => { if (o.line_item_id) map[o.line_item_id] = Number(o.price); });
    return map;
  }, [priceOverrides]);

  const tradeTotals = useMemo(() => {
    const map = {};
    (priceOverrides || []).forEach(o => { if (!o.line_item_id) map[o.trade] = Number(o.price); });
    return map;
  }, [priceOverrides]);

  // What each installer is paid for their lines. Only used to work out the
  // subcontractor's balance — the job's pricing is never changed by it.
  const { data: payAllocations = [], refetch: refetchPayAllocations } = useQuery({
    queryKey: ['installer-pay-allocations', quote.id],
    queryFn: () => base44.entities.InstallerPayAllocation.filter({ quote_id: quote.id }, null, 500),
    staleTime: 15000,
  });

  const payByLine = useMemo(() => {
    const map = {};
    (payAllocations || []).forEach(a => { if (a.line_item_id) map[a.line_item_id] = Number(a.amount); });
    return map;
  }, [payAllocations]);

  // Saves the price the installer is shown. A cleared price goes back to the
  // installer price scheduling approved.
  const savePrice = async (trade, lineItemId, price) => {
    try {
      const res = await base44.functions.invoke('saveInstallerScopePrice', {
        quoteId: quote.id,
        trade,
        lineItemId,
        price,
      });
      if (res?.data?.success === false || res?.data?.error) {
        throw new Error(res.data.error || 'Could not save the price');
      }
      await refetchPriceOverrides();
      toast.success(price === null ? 'Price restored to the approved amount' : 'Installer price updated');
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'Could not save the price');
    }
  };

  // Saves what an installer is paid for one line. Clearing it removes the
  // allocation, so that line no longer comes off the Labour total.
  const savePay = async (trade, lineItemId, installerName, amount) => {
    try {
      const res = await base44.functions.invoke('saveInstallerPayAllocation', {
        quoteId: quote.id,
        trade,
        lineItemId,
        installerName,
        amount,
      });
      if (res?.data?.success === false || res?.data?.error) {
        throw new Error(res.data.error || 'Could not save the installer pay');
      }
      await refetchPayAllocations();
      toast.success(amount === null ? 'Installer pay cleared' : 'Installer pay updated');
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'Could not save the installer pay');
    }
  };

  // Line-level installer assignment. Links already issued carry the lines they
  // cover, so an installer stays assigned when the drawer is reopened.
  const [lineOverrides, setLineOverrides] = useState({});
  const assignments = useMemo(() => {
    const map = {};
    links.forEach(l => (l.line_item_ids || []).forEach(id => { map[id] = l.installer_name; }));
    return { ...map, ...lineOverrides };
  }, [links, lineOverrides]);

  const assignLines = (ids, installerName) =>
    setLineOverrides(prev => {
      const next = { ...prev };
      ids.forEach(id => { next[id] = installerName; });
      return next;
    });

  // Unassigning a line takes the installer's pay for it with it, so the
  // removal runs on the server before the line leaves the assignment.
  const unassignInstaller = async (trade, allLineIds, ids, installerName) => {
    const res = await base44.functions.invoke('unassignInstaller', {
      quoteId: quote.id,
      trade,
      installerName: installerName || '',
      lineItemIds: ids,
      tradeLineIds: allLineIds,
    });
    if (res?.data?.success === false || res?.data?.error) {
      throw new Error(res.data.error || 'Could not unassign the installer');
    }
    assignLines(ids, '');
    await Promise.all([refetchLinks(), refetchPayAllocations()]);
  };

  const handleAssignLine = (trade, allLineIds, id, name) => {
    if (name) {
      assignLines([id], name);
      return;
    }
    unassignInstaller(trade, allLineIds, [id], assignments[id] || '')
      .catch(e => toast.error(e?.response?.data?.error || e?.message || 'Could not unassign the installer'));
  };

  const myName = (contractorName || '').toLowerCase();

  // General Labour preview of this job.
  const [glPreviewOpen, setGlPreviewOpen] = useState(false);

  // The pricing treatment scheduling chose for each trade of this job.
  const { byTrade } = useTradeInstallerPricing(quote.id);

  // Only this crew's lines, and never a line scheduling hid from subcontractors.
  const myServices = useMemo(() => {
    const items = (panelData?.services?.length ? panelData.services : assignedItems.filter(i => i.quote_id === quote.id));
    return items.filter(s => {
      if (s.is_hidden_from_subcontractor) return false;
      const assigned = (s.assigned_contractor_name || '').toLowerCase();
      return !assigned || assigned === myName;
    });
  }, [panelData?.services, assignedItems, quote.id, myName]);

  const tradeGroups = useMemo(
    () => TRADES
      .map(trade => ({ trade, items: myServices.filter(s => belongsToTrade(s, trade)) }))
      .filter(g => g.items.length > 0),
    [myServices],
  );

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" onClick={onClose} />

      <div className="fixed right-0 top-0 bottom-0 z-50 w-full max-w-3xl bg-background shadow-2xl flex flex-col border-l border-border overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b bg-muted/30 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-lg bg-primary/10 shrink-0">
              <HardHat className="w-4 h-4 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-sm leading-tight truncate">Scope Documents</p>
              <p className="text-xs text-muted-foreground truncate">
                {quote.customer_name} · {quote.quote_number}{quote.renovation_type ? ` · ${quote.renovation_type}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => setGlPreviewOpen(true)}
              title="Preview this job's General Labour scope"
            >
              <Eye className="w-3.5 h-3.5" /> Preview General Labour
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={onClose}>
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {isLoading ? (
            <div className="flex items-center justify-center py-16 text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : tradeGroups.length === 0 ? (
            <p className="text-sm text-muted-foreground italic py-10 text-center">No scope documents on this job yet.</p>
          ) : (
            tradeGroups.map(g => {
              const pricing = scopePricingOptions(byTrade[g.trade]?.pricing_options);
              const tradeInstallers = installers.filter(i => !i.trade || i.trade === g.trade || g.trade === 'Labour');
              const lineIds = g.items.map(i => i.id).filter(Boolean);
              // The General Labour scope this document can carry along with it.
              const labourIds = generalLabourScopeItems(myServices, g.trade).map(i => i.id).filter(Boolean);
              return (
                <TradeCard
                  key={g.trade}
                  trade={g.trade}
                  items={g.items}
                  showPrices={pricing.showPrices}
                  showLineAmounts={pricing.showLineAmounts}
                  installers={tradeInstallers}
                  assignments={assignments}
                  onAssignLine={(id, name) => handleAssignLine(g.trade, lineIds, id, name)}
                  linePrices={linePrices}
                  tradeTotals={tradeTotals}
                  onSaveLinePrice={(id, amount, qty) => savePrice(g.trade, id, amount === null ? null : amount / (qty || 1))}
                  onSaveTotal={amount => savePrice(g.trade, '', amount)}
                  showInstallerPay={g.trade === 'Labour'}
                  payAllocations={payByLine}
                  onSavePay={(lineItemId, installerName, amount) => savePay(g.trade, lineItemId, installerName, amount)}
                  footer={
                    <AssignInstallerLink
                      quote={quote}
                      trade={g.trade}
                      installers={tradeInstallers}
                      pricingOptions={byTrade[g.trade]?.pricing_options || byTrade[g.trade]?.pricing_mode}
                      links={links.filter(l => l.trade === g.trade && !l.revoked)}
                      onCreated={refetchLinks}
                      lineIds={lineIds}
                      assignments={assignments}
                      onAssignLines={assignLines}
                      priceOverrides={priceOverrides}
                      generalLabourLineIds={labourIds}
                      onUnassign={(ids, name) => unassignInstaller(g.trade, lineIds, ids, name)}
                    />
                  }
                />
              );
            })
          )}
        </div>
      </div>

      <GeneralLabourPreviewDialog
        open={glPreviewOpen}
        onClose={() => setGlPreviewOpen(false)}
        quote={quote}
        services={myServices}
      />
    </>
  );
}