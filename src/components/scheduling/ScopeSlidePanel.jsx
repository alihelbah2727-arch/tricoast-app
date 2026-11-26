import React, { Suspense, useState, useEffect } from 'react';
import { lazyRetry as lazy } from '@/lib/lazyRetry';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { X, HardHat, ExternalLink, DollarSign, ChevronDown, ChevronRight, FileText, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ScopePanel from '@/components/quote/ScopePanel';
import ScopeAuditTrail from '@/components/scheduling/ScopeAuditTrail';
import ResizeDivider from '@/components/scheduling/ResizeDivider';
import { buildGeneralLabourScopeHtml } from '@/lib/buildGeneralLabourScope';
import { formatCurrency, computeTradeCosts, computeCondoCharge } from '@/lib/quoteUtils';
import { applyOriginalTradePricing } from '@/lib/afsTradePricing';
import useJobAfsRollup from '@/lib/useJobAfsRollup';
import { resolveQuoteCity } from '@/lib/quoteCity';

// The quote itself is rendered in the pane beside the scope documents, so
// scheduling can read it without leaving the job.
const QuotePreviewPane = lazy(() => import('@/pages/QuotePreview'));
// "Edit Quote" inside that preview swaps the same pane over to the Quote
// Builder, so scheduling edits the quote without leaving the hub.
const QuoteBuilderPane = lazy(() => import('@/pages/QuoteBuilder'));

function CostBreakdown({ quote, services = [], scopeLineItems = [], quoteReports = [], onAfterDisposalSave }) {
  // AFS change orders on this job roll into its contract total here, so
  // scheduling sees the job's full financial picture in one place.
  const afs = useJobAfsRollup(quote);
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const [disposalFee, setDisposalFee] = useState(quoteReports[0]?.disposal_fee ?? 350);
  const [saving, setSaving] = useState(false);

  // Sync disposalFee once the batched quoteReports arrive (after the panel open).
  useEffect(() => {
    if (quoteReports[0]?.disposal_fee != null) {
      setDisposalFee(quoteReports[0].disposal_fee);
    }
  }, [quoteReports]);

  const saveDisposalFee = async (value) => {
    setSaving(true);
    try {
      const report = quoteReports[0];
      if (report?.id) {
        await base44.entities.QuoteReport.update(report.id, { disposal_fee: value });
      } else {
        await base44.entities.QuoteReport.create({ quote_id: quote.id, disposal_fee: value });
      }
      onAfterDisposalSave?.();
    } finally {
      setSaving(false);
    }
  };
  const taxLabel = ['Alberta', 'Calgary', 'Edmonton'].includes(quote.region) ? 'GST'
    : quote.region === 'British Columbia' ? 'PST+GST' : 'HST';

  // Compute management fee from line items if the stored value is 0 but toggle is on
  const computedManagementFee = React.useMemo(() => {
    if (!quote.management_fee_enabled) return 0;
    if ((quote.management_fee || 0) > 0) return quote.management_fee;
    return services.reduce((sum, s) => {
      if (!s.include_management_fee) return sum;
      const scopeTotal = Object.values(s.scope_labour_prices || {}).reduce((a, v) => a + (v || 0), 0);
      const base = scopeTotal > 0 ? scopeTotal : (s.unit_price || 0);
      return sum + base * 0.25 * (s.quantity || 1);
    }, 0);
  }, [quote, services]);

  const materialsMarkup = quote.materials_markup_pct || 55;
  const materialsCost = quote.material_total > 0
    ? quote.material_total / (1 + materialsMarkup / 100)
    : 0;

  // Scheduling's own condo toggle, falling back to the sales-side one. The
  // surcharge is 10% of the Labour scope subtotal.
  const condoEnabled = quote.scope_condo_charge_enabled ?? !!quote.condo_charge_enabled;
  const condoCharge = computeCondoCharge(services, scopeLineItems, condoEnabled);

  const rows = [
    { label: 'Services Total', value: quote.service_total },
    materialsCost > 0 && { label: `Materials Cost (pre ${materialsMarkup}% markup)`, value: materialsCost, sub: true },
    { label: 'Materials Total', value: quote.material_total },
    { label: 'Disposal Fee', value: disposalFee, editable: true },
    quote.management_fee_enabled && { label: '25% Management Fee', value: computedManagementFee },
    condoEnabled && condoCharge > 0 && { label: 'Condo Surcharge (10% Labour)', value: condoCharge },
    quote.contingency_enabled && quote.contingency_amount > 0 && { label: 'Contingency', value: quote.contingency_amount },
    { label: 'Subtotal', value: quote.subtotal, bold: true, border: true },
    { label: `${taxLabel} (${quote.tax_rate || 0}%)`, value: quote.tax_amount },
    { label: 'Total', value: quote.total, bold: true, large: true, border: true },
    afs.count > 0 && { label: `AFS Changes (${afs.count})`, value: afs.afsTotal },
    afs.count > 0 && { label: 'Total incl. AFS', value: afs.contractTotal, bold: true, border: true },
  ].filter(Boolean);

  return (
    <div className="border rounded-xl bg-white shadow-sm overflow-hidden mb-4">
      <button
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/20 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2">
          <DollarSign className="w-4 h-4 text-emerald-600" />
          <span className="text-sm font-bold text-foreground">Cost Breakdown</span>

        </div>
        {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
      </button>
      {open && (
        <div className="border-t px-4 py-3 space-y-1.5">
          {rows.map((row, i) => (
            <div key={i} className={`flex justify-between text-sm items-center ${row.border ? 'border-t pt-2 mt-1' : ''} ${row.sub ? 'pl-3' : ''}`}>
              <span className={row.bold ? 'font-semibold' : row.sub ? 'text-muted-foreground/70 text-xs italic' : 'text-muted-foreground'}>{row.label}</span>
              {row.editable ? (
                <input
                  type="number"
                  className="w-24 text-right text-sm font-medium border rounded px-2 py-0.5 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
                  value={disposalFee}
                  onChange={e => setDisposalFee(parseFloat(e.target.value) || 0)}
                  onBlur={e => saveDisposalFee(parseFloat(e.target.value) || 0)}
                />
              ) : (
                <span className={row.large ? 'text-base font-bold text-primary' : row.bold ? 'font-semibold' : row.sub ? 'text-xs text-muted-foreground/70' : 'font-medium'}>
                  {formatCurrency(row.value || 0)}
                </span>
              )}
            </div>
          ))}
          {/* Margin section */}
          {(() => {
            const { totalScopeCosts, breakdown } = computeTradeCosts(services, scopeLineItems, condoEnabled);
            const hdFee = (quote.subtotal || 0) * 0.12;
            const additionalHdFee = (quote.subtotal || 0) * 0.0125;
            const material = materialsCost || 0;
            const profit = (quote.subtotal || 0) - totalScopeCosts - material - hdFee - additionalHdFee - disposalFee;
            const margin = quote.subtotal > 0 ? (profit / quote.subtotal) * 100 : null;
            const marginColor = margin === null ? 'text-muted-foreground' : margin >= 30 ? 'text-emerald-600' : margin >= 15 ? 'text-amber-600' : 'text-red-500';
            return (
              <div className="mt-3 pt-2 border-t space-y-1.5">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">HD Fees (13.25%)</span>
                  <span className="font-medium text-muted-foreground">−{formatCurrency(hdFee + additionalHdFee)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <div className="text-muted-foreground">
                    Trade Costs
                    {Object.keys(breakdown).length > 0 && (
                      <div className="pl-3 mt-1 space-y-0.5">
                        {Object.entries(breakdown).map(([t, v]) => (
                          <div key={t} className="flex justify-between text-xs text-muted-foreground/70">
                            <span>{t}</span>
                            <span>{formatCurrency(v)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <span className="font-medium text-muted-foreground">−{formatCurrency(totalScopeCosts)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Est. Net Profit</span>
                  <span className="font-medium">{formatCurrency(profit)}</span>
                </div>
                <div className="flex justify-between text-sm border-t pt-2 mt-1">
                  <span className="font-semibold">Margin</span>
                  <span className={`font-bold ${marginColor}`}>{margin !== null ? `${margin.toFixed(1)}%` : '—'}</span>
                </div>
              </div>
            );
          })()}
          {quote.monthly_loan_estimate > 0 && (
            <div className="bg-muted/40 rounded-md px-3 py-2 flex justify-between text-xs mt-2">
              <span className="text-muted-foreground">Monthly Loan (2.33%)</span>
              <span className="font-medium">{formatCurrency(quote.monthly_loan_estimate)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ScopePanelContent({ quote, materialLineItems, onSendGeneralLabour, autoOpenSchedule, autoOpenPreviewTrade, isScheduling }) {
  const queryClient = useQueryClient();

  // Single batched read (backend runs as service role) returns services,
  // scopeLineItems, attachments, scopeReviews, and quoteReports in one round
  // trip. This replaces 5 parallel entity reads that burst past the platform's
  // per-minute API rate limit on non-admin roles, leaving the trade cards at
  // "0 items" even when data existed. Service-role invocation is also not
  // billed against the user's per-minute rate limit.
  const { data: panelData, error: servicesError, refetch: refetchPanelData } = useQuery({
    queryKey: ['scope-panel-data', quote.id],
    queryFn: async () => {
      const res = await base44.functions.invoke('getScopePanelData', { quoteId: quote.id });
      return res?.data;
    },
    // Reopening the same job's panel within the freshness window reuses the data
    // it already read instead of reading every collection again. Edits made in
    // the panel invalidate this key explicitly, so they still show up at once.
    staleTime: 30_000,
  });

  const services = panelData?.services || [];

  // AFS change orders on this job show inside the matching trade card, credited
  // at the original job's trade price for the changed service.
  const afsServices = React.useMemo(
    () => applyOriginalTradePricing(panelData?.afsServices || [], services),
    [panelData?.afsServices, services],
  );
  const scopeLineItems = panelData?.scopeLineItems || [];
  const attachments = panelData?.attachments || [];
  const scopeReviews = panelData?.scopeReviews || [];
  const quoteReports = panelData?.quoteReports || [];
  // EmailLogs come from the same batched service-role call so the Scheduling
  // role's Communications thread doesn't vanish after a page refresh.
  const emailLogs = panelData?.emailLogs;
  // Subcontractors come from the same batched service-role call so the
  // Scheduling role's "Send Scope" contractor dropdown isn't left empty by a
  // rate-limited browser-side Subcontractor.filter.
  const subcontractors = panelData?.subcontractors || [];

  const mergedFromIds = quote.merged_from_quote_ids || [];
  const { data: sourceQuotes = [] } = useQuery({
    queryKey: ['source-quotes', quote.id],
    queryFn: async () => {
      const results = await Promise.all(mergedFromIds.map(id => base44.entities.Quote.get(id)));
      return results.filter(Boolean);
    },
    enabled: mergedFromIds.length > 0,
    staleTime: 60000,
  });

  const suggestedScheduleDate = (() => {
    const onlineItems = materialLineItems.filter(m => m.quote_id === quote.id && m.source === 'Online' && m.eta);
    if (onlineItems.length === 0) return undefined;
    return onlineItems.map(m => m.eta).sort().pop();
  })();

  return (
    <>
      <CostBreakdown quote={quote} services={services} scopeLineItems={scopeLineItems} quoteReports={quoteReports} onAfterDisposalSave={refetchPanelData} />
      <ScopePanel
        quote={quote}
        services={services}
        afsServices={afsServices}
        attachments={attachments}
        scopeLineItems={scopeLineItems}
        scopeReviews={scopeReviews}
        refetchScopeLineItems={refetchPanelData}
        refetchAttachments={refetchPanelData}
        buildGeneralLabourHtml={() => buildGeneralLabourScopeHtml(quote, services, [], sourceQuotes)}
        onSendGeneralLabour={() => onSendGeneralLabour(quote)}
        onServicesSaved={() => {
          queryClient.invalidateQueries({ queryKey: ['scope-panel-data', quote.id] });
          // Force an immediate refetch so edits/saves are visible even when the
          // previous result is still inside its staleTime window.
          refetchPanelData();
        }}
        onQuoteUpdate={async (data) => {
          await base44.entities.Quote.update(quote.id, data);
          queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
        }}
        suggestedScheduleDate={suggestedScheduleDate}
        autoOpenSchedule={autoOpenSchedule}
        autoOpenPreviewTrade={autoOpenPreviewTrade}
        isScheduling={isScheduling}
        servicesLoadError={servicesError}
        contractors={subcontractors}
        emailLogs={emailLogs}
      />
      <ScopeAuditTrail quoteId={quote.id} />
    </>
  );
}

export default function ScopeSlidePanel({ quote, materialLineItems, onSendGeneralLabour, onClose, autoOpenSchedule = false, autoOpenPreviewTrade = null }) {
  const { user } = useAuth();
  const [quoteOpen, setQuoteOpen] = useState(false);
  // Width of the scope-documents pane while the quote is open beside it; the
  // divider between the panes drags to change it.
  const [scopeWidth, setScopeWidth] = useState(760);
  const [wideEnough, setWideEnough] = useState(
    () => typeof window !== 'undefined' && window.innerWidth >= 1024
  );
  // Which view the left pane shows: the quote preview, or the Quote Builder it
  // opens in place when "Edit Quote" is clicked.
  const [editTarget, setEditTarget] = useState(null);
  const queryClient = useQueryClient();
  const isScheduling = true;

  // A route asked for by the preview stays inside this pane: the Quote Builder
  // opens here; anything else closes the pane.
  const handlePreviewExit = (path) => {
    const match = typeof path === 'string' ? path.match(/^\/quote\/([^/?#]+)(?:\?(.*))?$/) : null;
    if (!match) { setQuoteOpen(false); return; }
    const params = new URLSearchParams(match[2] || '');
    setEditTarget({
      id: match[1],
      afs: params.get('afs') === '1',
      addonId: params.get('addonId') || undefined,
    });
  };

  const handleBuilderExit = (path) => {
    setEditTarget(null);
    if (typeof path !== 'string' || !path.startsWith('/quote-preview/')) setQuoteOpen(false);
    // Saved edits must show up in the preview and in the scope documents.
    queryClient.invalidateQueries({ queryKey: ['scope-panel-data', quote?.id] });
  };

  const closeQuotePane = () => {
    setEditTarget(null);
    setQuoteOpen(false);
  };

  useEffect(() => {
    const onResize = () => setWideEnough(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Never let either pane collapse below a usable width.
  const resizeScopePane = (fromRight, totalWidth) => {
    setScopeWidth(Math.min(Math.max(fromRight, 360), Math.max(360, totalWidth - 360)));
  };

  if (!quote) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Side-by-side quote preview (left pane) */}
      {quoteOpen && (
        <div
          style={wideEnough ? { width: `calc(100% - ${scopeWidth}px)` } : undefined}
          className={`fixed left-0 top-0 bottom-0 z-50 w-full bg-background shadow-2xl flex flex-col border-r border-border overflow-hidden ${wideEnough ? 'max-w-full' : 'max-w-3xl'}`}
        >
          <div className="flex items-center justify-between px-5 py-3 border-b bg-muted/30 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="w-4 h-4 text-primary shrink-0" />
              <p className="font-bold text-sm leading-tight truncate">{editTarget ? 'Quote Builder' : 'Quote Preview'}</p>
            </div>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={closeQuotePane}>
              <X className="w-4 h-4" />
            </Button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto bg-white px-5 py-4">
            <Suspense
              fallback={(
                <div className="flex items-center justify-center py-20">
                  <Loader2 className="w-7 h-7 animate-spin text-muted-foreground" />
                </div>
              )}
            >
              {editTarget ? (
                <QuoteBuilderPane
                  id={editTarget.id}
                  afs={editTarget.afs}
                  addonId={editTarget.addonId}
                  embedded
                  onExit={handleBuilderExit}
                />
              ) : (
                <QuotePreviewPane id={quote.id} embedded onExit={handlePreviewExit} />
              )}
            </Suspense>
          </div>
        </div>
      )}

      {/* Drag handle between the quote preview and the scope documents */}
      {quoteOpen && wideEnough && (
        <div className="fixed top-0 bottom-0 z-50" style={{ right: scopeWidth }}>
          <ResizeDivider
            getBounds={() => ({ right: window.innerWidth, width: window.innerWidth })}
            onResize={resizeScopePane}
          />
        </div>
      )}

      {/* Slide-over panel (right pane) */}
      <div
        style={quoteOpen && wideEnough ? { width: scopeWidth } : undefined}
        className={`fixed right-0 top-0 bottom-0 z-50 w-full bg-background shadow-2xl flex flex-col border-l border-border overflow-hidden ${quoteOpen && wideEnough ? 'max-w-full' : 'max-w-3xl'}`}
      >
        {/* Panel header */}
        <div className="flex items-center justify-between px-5 py-4 border-b bg-muted/30 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-lg bg-primary/10 shrink-0">
              <HardHat className="w-4 h-4 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-sm leading-tight truncate">Scope Documents</p>
              <p className="text-xs text-muted-foreground truncate">
                {quote.customer_name}{resolveQuoteCity(quote) ? `, ${resolveQuoteCity(quote)}` : ''} · {quote.quote_number} · {quote.renovation_type}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs" onClick={() => { if (quoteOpen) closeQuotePane(); else setQuoteOpen(true); }}>
              <ExternalLink className="w-3.5 h-3.5" /> {quoteOpen ? 'Hide Quote' : 'Open Quote'}
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose}>
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto px-5 pb-8">
          <ScopePanelContent
            quote={quote}
            materialLineItems={materialLineItems}
            onSendGeneralLabour={onSendGeneralLabour}
            autoOpenSchedule={autoOpenSchedule}
            autoOpenPreviewTrade={autoOpenPreviewTrade}
            isScheduling={isScheduling}
          />
        </div>
      </div>
    </>
  );
}