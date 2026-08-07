import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PencilLine, Plus, Trash2, History, Loader2 } from 'lucide-react';
import { format, formatDistanceToNow, parseISO } from 'date-fns';

const STATUS_STYLES = {
  'Sold': 'bg-emerald-100 text-emerald-700',
  'Sold Paid in Full': 'bg-emerald-100 text-emerald-700',
  'Sent': 'bg-blue-100 text-blue-700',
  'Pending': 'bg-amber-100 text-amber-700',
  'New': 'bg-slate-100 text-slate-600',
  'Merged': 'bg-purple-100 text-purple-700',
  'Cancelled': 'bg-red-100 text-red-700',
};

function StatusBadge({ status }) {
  if (!status) return null;
  return (
    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${STATUS_STYLES[status] || 'bg-muted text-muted-foreground'}`}>
      {status}
    </span>
  );
}

const ACTION_META = {
  created: { label: 'Added', icon: Plus, badge: 'bg-emerald-100 text-emerald-700', dot: 'bg-emerald-500' },
  updated: { label: 'Edited', icon: PencilLine, badge: 'bg-blue-100 text-blue-700', dot: 'bg-blue-500' },
  deleted: { label: 'Removed', icon: Trash2, badge: 'bg-red-100 text-red-700', dot: 'bg-red-500' },
};

const FIELD_LABELS = {
  material: 'Material',
  sku: 'SKU',
  store: 'Store',
  source: 'Source',
  eta: 'ETA',
  quantity: 'Quantity',
  qty_unit: 'Qty Unit',
  unit_price: 'Unit Price',
  material_allowance: 'Material Allowance',
  retail: 'Retail',
  price_per_unit_sold: 'Price Per Unit Sold',
  total_allowance: 'Total Allowance',
  description: 'Description',
  vendor_name: 'Vendor',
};

// Parses a MaterialLineItemLog "changes" JSON string into readable field rows.
function parseChanges(log) {
  if (!log.changes) return [];
  try {
    const obj = JSON.parse(log.changes);
    return Object.entries(obj).map(([field, val]) => ({
      field,
      old: val?.old,
      new: val?.new,
    }));
  } catch {
    return [];
  }
}

function ChangesTable({ log }) {
  const changes = parseChanges(log);
  if (changes.length === 0) return null;
  return (
    <div className="mt-2 ml-1 overflow-hidden rounded-md border border-border">
      <table className="w-full text-xs">
        <tbody>
          {changes.map(({ field, old, new: newVal }, i) => (
            <tr key={i} className={i % 2 ? 'bg-muted/30' : 'bg-card'}>
              <td className="px-2 py-1 font-medium align-top text-muted-foreground w-28">{FIELD_LABELS[field] || field}</td>
              <td className="px-2 py-1 align-top">
                <span className="text-muted-foreground line-through">{String(old ?? '') || '—'}</span>
                <span className="mx-1 text-muted-foreground">→</span>
                <span className="font-medium text-foreground">{String(newVal ?? '') || '—'}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EditRow({ log, quoteByQuoteId }) {
  const meta = ACTION_META[log.action] || ACTION_META.updated;
  const Icon = meta.icon;
  const quote = log.quote_id ? quoteByQuoteId[log.quote_id] : null;
  return (
    <div className="rounded-lg border bg-card p-3 shadow-sm">
      <div className="flex items-start gap-3">
        <div className={`mt-0.5 p-1.5 rounded-md ${meta.badge} shrink-0`}>
          <Icon className="w-3.5 h-3.5" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className={`text-[11px] px-1.5 py-0 border-transparent ${meta.badge}`}>{meta.label}</Badge>
            <p className="text-sm font-medium text-foreground truncate">{log.material_name || 'Material'}</p>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {quote ? (
              <>
                {quote.quote_number} · {quote.customer_name} <StatusBadge status={quote.status} />
              </>
            ) : (
              <>
                #{log.quote_id?.slice(-6) || '—'}
              </>
            )}
            {log.actor_name ? ` · by ${log.actor_name}` : log.actor_email ? ` · by ${log.actor_email}` : ''}
            {log.created_date && (
              <>
                {' '}· {format(parseISO(log.created_date), 'MMM d, yyyy')} ({formatDistanceToNow(parseISO(log.created_date), { addSuffix: true })})
              </>
            )}
          </p>
          {log.description && (
            <p className="text-xs text-foreground mt-1.5">{log.description}</p>
          )}
          <ChangesTable log={log} />
        </div>
      </div>
    </div>
  );
}

export default function LatestMaterialEdits() {
  const [quoteFilter, setQuoteFilter] = useState('all');

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['purchasing-action-quotes-all'],
    queryFn: () => base44.entities.Quote.list('-updated_date', 2000),
    staleTime: 60000,
  });

  const { data: materialLogs = [], isLoading: loadingLogs } = useQuery({
    queryKey: ['purchasing-action-material-logs'],
    queryFn: () => base44.entities.MaterialLineItemLog.list('-created_date', 2000),
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  });

  const quoteByQuoteId = useMemo(() => {
    const m = {};
    quotes.forEach(q => { m[q.id] = q; });
    return m;
  }, [quotes]);

  const isSold = q => q && (q.status === 'Sold' || q.status === 'Sold Paid in Full');

  // Sold jobs that have edits made AFTER they were sold — powers the per-job filter.
  const jobsWithEdits = useMemo(() => {
    const counts = {};
    materialLogs.forEach(log => {
      const q = log.quote_id ? quoteByQuoteId[log.quote_id] : null;
      if (!isSold(q)) return;
      const soldAt = q.sold_date ? new Date(q.sold_date) : null;
      if (soldAt && !isNaN(soldAt.valueOf()) && new Date(log.created_date) < soldAt) return;
      counts[log.quote_id] = (counts[log.quote_id] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([id, count]) => ({ quote: quoteByQuoteId[id], count }))
      .sort((a, b) => new Date(b.quote.updated_date) - new Date(a.quote.updated_date));
  }, [materialLogs, quoteByQuoteId]);

  // Edits made during the sold phase (post sold_date) on sold jobs, newest first.
  const allEdits = useMemo(() => {
    return materialLogs
      .filter(log => log.quote_id)
      .map(log => {
        const q = quoteByQuoteId[log.quote_id];
        if (!isSold(q)) return null;
        const soldAt = q.sold_date ? new Date(q.sold_date) : null;
        if (soldAt && !isNaN(soldAt.valueOf()) && new Date(log.created_date) < soldAt) return null;
        return { log, q };
      })
      .filter(Boolean)
      .sort((a, b) => new Date(b.log.created_date) - new Date(a.log.created_date));
  }, [materialLogs, quoteByQuoteId]);

  const filtered = useMemo(() => {
    if (quoteFilter === 'all') return allEdits;
    return allEdits.filter(e => e.log.quote_id === quoteFilter);
  }, [allEdits, quoteFilter]);

  if (loadingQuotes || loadingLogs) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-primary/10">
              <History className="w-4 h-4 text-primary" />
            </div>
            <div>
              <p className="text-sm font-semibold">Material Edit Activity (Sold Jobs)</p>
              <p className="text-xs text-muted-foreground">Material changes made after each job was sold</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground">{filtered.length} edit{filtered.length !== 1 ? 's' : ''}</span>
            <Select value={quoteFilter} onValueChange={setQuoteFilter}>
              <SelectTrigger className="h-9 w-64 text-sm">
                <SelectValue placeholder="All sold jobs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sold jobs ({allEdits.length})</SelectItem>
                {jobsWithEdits.map(({ quote: q, count }) => (
                  <SelectItem key={q.id} value={q.id}>
                    {q.quote_number} — {q.customer_name} ({count})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card className="p-10 text-center">
          <History className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
          <p className="text-sm font-medium">No material edits on sold jobs</p>
          <p className="text-xs text-muted-foreground mt-1">No materials have been changed on a job since it was sold.</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map(({ log }) => (
            <EditRow key={log.id} log={log} quoteByQuoteId={quoteByQuoteId} />
          ))}
        </div>
      )}
    </div>
  );
}