import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  ArrowLeft, ExternalLink, FileText, Package, Calendar, Hammer,
  UserCheck, Clock, MapPin, CheckCircle,
} from 'lucide-react';
import { format } from 'date-fns';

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

export default function LeadQuotePanel({ quote, onBack, onOpenFull }) {
  const isJob = quote.status === 'Sold' || quote.status === 'Sold Paid in Full';

  const { data: counts } = useQuery({
    queryKey: ['leadQuotePanelCounts', quote.id],
    queryFn: async () => {
      const [services, materials] = await Promise.all([
        base44.entities.ServiceLineItem.count({ quote_id: quote.id }),
        base44.entities.MaterialLineItem.count({ quote_id: quote.id }),
      ]);
      return { services, materials };
    },
    staleTime: 60000,
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={onBack} className="h-8 gap-1.5 px-2 text-xs">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to lead
        </Button>
        <Button size="sm" onClick={onOpenFull} className="h-8 gap-1.5 text-xs">
          <ExternalLink className="w-3.5 h-3.5" /> Open full {isJob ? 'job' : 'quote'}
        </Button>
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

        {counts && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><FileText className="w-3 h-3" /> {counts.services} service line{counts.services !== 1 ? 's' : ''}</span>
            <span className="flex items-center gap-1"><Package className="w-3 h-3" /> {counts.materials} material line{counts.materials !== 1 ? 's' : ''}</span>
          </div>
        )}

        {(quote.notes || quote.after_sold_notes) && (
          <div className="space-y-1 border-t pt-2">
            {quote.notes && (
              <p className="text-xs text-muted-foreground line-clamp-2"><span className="font-medium text-foreground">Notes:</span> {quote.notes}</p>
            )}
            {quote.after_sold_notes && (
              <p className="text-xs text-muted-foreground line-clamp-2"><span className="font-medium text-foreground">After sold:</span> {quote.after_sold_notes}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}