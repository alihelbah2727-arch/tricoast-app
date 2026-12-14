import React, { useState, useEffect, Suspense, lazy } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ArrowLeft, MapPin, Eye, Loader2, Pencil } from 'lucide-react';
import { format } from 'date-fns';
import LeadQuoteLineSummary from '@/components/leads/LeadQuoteLineSummary';

// The full quote editor and preview are heavy — only load them when asked for.
const QuoteBuilder = lazy(() => import('@/pages/QuoteBuilder'));
const QuotePreview = lazy(() => import('@/pages/QuotePreview'));

function EditorSpinner() {
  return (
    <div className="flex justify-center py-16">
      <Loader2 className="w-7 h-7 animate-spin text-muted-foreground" />
    </div>
  );
}

const money = (v) => `$${Number(v || 0).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS_COLORS = {
  New: 'bg-blue-50 text-blue-700 border-blue-200',
  Pending: 'bg-purple-50 text-purple-700 border-purple-200',
  Sent: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Sold: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Sold Paid in Full': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Merged: 'bg-slate-50 text-slate-700 border-slate-200',
  Cancelled: 'bg-red-50 text-red-700 border-red-200',
};

function dateLabel(v) {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : format(d, 'MMM d, yyyy');
}

// One steady colour per kind of job, picked from its name (same rule as the Gantt chart).
const JOB_TYPE_HUES = [199, 265, 152, 28, 330, 48, 176, 292];
function jobTypeStyle(type) {
  let h = 0;
  for (const ch of String(type)) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return { '--h': JOB_TYPE_HUES[h % JOB_TYPE_HUES.length] };
}

// Where the quote stands, in plain words.
const STAGE_HINT = {
  New: 'Being written, not sent to the customer yet',
  Pending: 'Being written, not sent to the customer yet',
  Sent: 'Sent, waiting on the customer',
  Sold: 'Signed by the customer',
  'Sold Paid in Full': 'Signed and paid in full',
  Merged: 'Merged into another quote',
  Cancelled: 'Cancelled',
};

function PriceRow({ label, value, hint, strong, line }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 ${line ? 'border-t pt-1.5' : ''}`}>
      <dt className={strong ? 'font-semibold text-foreground' : 'text-muted-foreground'}>
        {label}
        {hint && <span className="block text-xs font-normal text-muted-foreground/80">{hint}</span>}
      </dt>
      <dd className={`tabular-nums ${strong ? 'font-semibold' : ''} text-foreground`}>{value}</dd>
    </div>
  );
}

// One date in the invoice heading; left out when empty.
function MetaRow({ label, value }) {
  if (!value) return null;
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium tabular-nums text-foreground">{value}</dd>
    </>
  );
}

export default function LeadQuotePanel({ quote: quoteProp, lead, onBack }) {
  const queryClient = useQueryClient();
  const [live, setLive] = useState(quoteProp);
  const [showPreview, setShowPreview] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => { setLive(quoteProp); }, [quoteProp?.id, quoteProp?.updated_date]);

  const quote = live;
  const isJob = quote.status === 'Sold' || quote.status === 'Sold Paid in Full';
  // New UI: the price shown as a sum, so each figure explains itself.
  const [materialsCost, setMaterialsCost] = useState(0);
  const taxAmount = quote.tax_amount ?? (Number(quote.total || 0) - Number(quote.subtotal || 0));
  const otherCharges = Number(quote.subtotal || 0) - Number(quote.service_total || 0) - Number(quote.material_total || 0);

  // Re-read the quote (and its lines) after editing so the panel shows what was saved.
  const refreshQuote = async () => {
    try {
      const fresh = await base44.entities.Quote.get(quoteProp.id);
      if (fresh) setLive(fresh);
    } catch (err) {
      console.warn('Could not refresh quote:', err?.message || err);
    }
    queryClient.invalidateQueries({ queryKey: ['customerQuotes'] });
    queryClient.invalidateQueries({ queryKey: ['leadQuotePanelServices', quoteProp.id] });
    queryClient.invalidateQueries({ queryKey: ['leadQuotePanelMaterials', quoteProp.id] });
  };

  // The builder's Preview action asks for the preview route — show it here instead.
  const handleEditorExit = (path) => {
    setEditing(false);
    if (typeof path === 'string' && path.startsWith('/quote-preview/')) setShowPreview(true);
    refreshQuote();
  };

  // The preview's Edit action asks for the editor route — show it here instead.
  const handlePreviewExit = (path) => {
    setShowPreview(false);
    if (typeof path === 'string' && path.startsWith('/quote/')) setEditing(true);
    refreshQuote();
  };

  // The full quote editor opens right here instead of leaving the lead.
  if (editing) {
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={() => handleEditorExit()} className="h-8 gap-1.5 px-2 text-xs">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to quote summary
          </Button>
          <span className="text-xs text-muted-foreground">Editing {quote.quote_number}</span>
        </div>
        {/* No overflow-hidden here: it would turn this card into a non-scrolling
            scrollport and the builder's sticky Save/totals bar would never stick. */}
        <div className="rounded-xl border bg-card">
          <Suspense fallback={<EditorSpinner />}>
            <QuoteBuilder id={quote.id} embedded onExit={handleEditorExit} />
          </Suspense>
        </div>
      </div>
    );
  }

  // The quote preview opens right here instead of leaving the lead.
  if (showPreview) {
    return (
      <div className="space-y-2">
        <Button variant="ghost" size="sm" onClick={() => handlePreviewExit()} className="h-8 gap-1.5 px-2 text-xs">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to quote summary
        </Button>
        <div className="overflow-hidden rounded-xl border bg-card">
          <Suspense fallback={<EditorSpinner />}>
            <QuotePreview id={quote.id} embedded onExit={handlePreviewExit} />
          </Suspense>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={onBack} className="h-8 gap-1.5 px-2 text-xs">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to lead
        </Button>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowPreview(true)} className="h-9 gap-1.5 text-xs" title="See the quote exactly as the customer will">
            <Eye className="w-3.5 h-3.5" /> See what the customer sees
          </Button>
          <Button size="sm" onClick={() => setEditing(true)} className="h-9 gap-1.5 text-xs" title="Open the full editor to change work, materials and prices">
            <Pencil className="w-3.5 h-3.5" /> {isJob ? 'Edit this job' : 'Edit this quote'}
          </Button>
        </div>
      </div>

      <div className="rounded-xl border bg-card p-6 shadow-sm sm:p-8 space-y-6" data-testid="lead-quote-panel">
        {/* Invoice heading: what it is on the left, its dates on the right */}
        <div className="flex flex-wrap items-start justify-between gap-6 border-b-2 border-foreground/70 pb-5">
          <div className="space-y-2">
            <p className="text-2xl font-bold uppercase tracking-[0.2em] text-foreground">{isJob ? 'Job' : 'Quote'}</p>
            <p className="font-mono text-sm font-semibold text-primary">{quote.quote_number}</p>
            <div className="flex flex-wrap items-center gap-2">
              {quote.renovation_type ? (
                <span className="job-type inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-bold" style={jobTypeStyle(quote.renovation_type)} title="Kind of job on this quote">{quote.renovation_type}</span>
              ) : (
                <span className="rounded border border-dashed border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">Type not set</span>
              )}
              <Badge variant="outline" className={`text-xs ${STATUS_COLORS[quote.status] || 'bg-slate-50 text-slate-700'}`}>
                {quote.status === 'Pending' || quote.status === 'New' ? 'Draft' : quote.status}
              </Badge>
              <span className="text-xs text-muted-foreground">{STAGE_HINT[quote.status] || ''}</span>
            </div>
          </div>
          <dl className="grid grid-cols-[auto_auto] gap-x-6 gap-y-1 text-sm" data-testid="quote-dates">
            <MetaRow label="Quote date" value={dateLabel(quote.quote_date)} />
            <MetaRow label="Site visit" value={dateLabel(quote.site_visit_date)} />
            <MetaRow label="Last sent" value={dateLabel(quote.last_sent_at)} />
            <MetaRow label="Sold" value={dateLabel(quote.sold_date)} />
            <MetaRow label="Job start" value={dateLabel(quote.job_start_date)} />
            <MetaRow label="Duration" value={quote.projected_duration} />
          </dl>
        </div>

        {/* Who it is for and who wrote it */}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Prepared for</p>
            <p className="font-semibold text-foreground">{quote.customer_name || lead?.customer_name || 'Customer not set'}</p>
            {quote.customer_address && <p className="flex items-start gap-1.5 text-sm text-muted-foreground"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />{quote.customer_address}</p>}
          </div>
          <div className="sm:text-right">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Prepared by</p>
            <p className="font-semibold text-foreground">{quote.sales_rep_name || 'No consultant set'}</p>
            {quote.project_manager_name && <p className="text-sm text-muted-foreground">Project manager: {quote.project_manager_name}</p>}
          </div>
        </div>

        <LeadQuoteLineSummary
          quote={quote}
          onLoaded={({ materialsCost: c }) => setMaterialsCost(c)}
          totals={(
            <div className="flex justify-end">
              <dl className="w-full max-w-sm space-y-1.5 text-sm" data-testid="quote-price">
                <PriceRow label="Work" value={money(quote.service_total)} />
                <PriceRow
                  label="Materials"
                  value={money(quote.material_total)}
                  hint={materialsCost > 0 && Math.abs((quote.material_total || 0) - materialsCost) > 0.5
                    ? `${money(materialsCost)} at cost, charged at ${(Number(quote.material_total || 0) / materialsCost).toFixed(2)} times cost`
                    : null}
                />
                {Math.abs(otherCharges) > 0.5 && <PriceRow label="Other charges and adjustments" value={money(otherCharges)} hint="Fees, credits or extras set in the quote editor" />}
                <PriceRow label="Subtotal" value={money(quote.subtotal)} strong line />
                <PriceRow label={`Tax${quote.tax_rate ? ` (${quote.tax_rate}%)` : ''}`} value={money(taxAmount)} />
                <div className="flex items-baseline justify-between gap-4 border-t-2 border-foreground/70 pt-2">
                  <dt className="text-sm font-bold uppercase tracking-wide text-foreground">Total</dt>
                  <dd className="text-xl font-bold tabular-nums text-foreground">{money(quote.total)}</dd>
                </div>
              </dl>
            </div>
          )}
        />

        {lead?.booking_id && (
          <div className="flex items-center justify-between border-t pt-3 text-xs">
            <span className="text-muted-foreground">Booking ID No.</span>
            <span className="font-mono font-semibold text-primary">{lead.booking_id}</span>
          </div>
        )}
      </div>
    </div>
  );
}