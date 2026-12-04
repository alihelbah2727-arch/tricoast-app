import React, { useState, useEffect, Suspense, lazy } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  ArrowLeft, FileText, Calendar, Hammer,
  UserCheck, Clock, MapPin, CheckCircle, Eye, Loader2, Pencil,
} from 'lucide-react';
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

const money = (v) => `$${Number(v || 0).toLocaleString('en-CA', { maximumFractionDigits: 2 })}`;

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

function Stat({ label, value }) {
  return (
    <div className="rounded-lg border bg-muted/30 px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Detail({ icon: Icon, label, value }) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-2">
      <Icon className="w-3.5 h-3.5 mt-0.5 shrink-0 text-muted-foreground" />
      <p className="text-xs">
        <span className="text-muted-foreground">{label}: </span>
        <span className="font-medium">{value}</span>
      </p>
    </div>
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
          <Button variant="outline" size="sm" onClick={() => setEditing(true)} className="h-8 gap-1.5 text-xs">
            <Pencil className="w-3.5 h-3.5" /> Edit {isJob ? 'job' : 'quote'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowPreview(true)} className="h-8 gap-1.5 text-xs">
            <Eye className="w-3.5 h-3.5" /> Preview {isJob ? 'job' : 'quote'}
          </Button>
        </div>
      </div>

      <div className="rounded-xl border bg-card p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-mono font-semibold text-primary">
            {isJob ? 'Job' : 'Quote'} {quote.quote_number}
          </span>
          <Badge variant="outline" className={`text-xs ${STATUS_COLORS[quote.status] || 'bg-slate-50 text-slate-700'}`}>
            {quote.status}
          </Badge>
          {quote.renovation_type && (
            <span className="text-xs text-muted-foreground">{quote.renovation_type}</span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Contract total" value={money(quote.total)} />
          <Stat label="Subtotal" value={money(quote.subtotal)} />
          <Stat label="Services" value={money(quote.service_total)} />
          <Stat label="Materials" value={money(quote.material_total)} />
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Detail icon={MapPin} label="Address" value={quote.customer_address} />
          <Detail icon={Calendar} label="Site visit" value={dateLabel(quote.site_visit_date)} />
          <Detail icon={FileText} label="Quote date" value={dateLabel(quote.quote_date)} />
          <Detail icon={CheckCircle} label="Sold" value={dateLabel(quote.sold_date)} />
          <Detail icon={Hammer} label="Job start" value={dateLabel(quote.job_start_date)} />
          <Detail icon={Clock} label="Duration" value={quote.projected_duration} />
          <Detail icon={UserCheck} label="Sales rep" value={quote.sales_rep_name} />
          <Detail icon={UserCheck} label="Project manager" value={quote.project_manager_name} />
        </div>

        <div className="border-t pt-3">
          <LeadQuoteLineSummary quote={quote} />
        </div>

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