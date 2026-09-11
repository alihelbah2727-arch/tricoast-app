import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Button } from '@/components/ui/button';
import {
  PencilLine, Plus, Trash2, History, Loader2, ChevronRight, Package, Users, Wrench,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { format, formatDistanceToNow, parseISO } from 'date-fns';
import MaterialEditsBriefing from '@/components/purchasing/MaterialEditsBriefing';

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
  created: { label: 'Added', icon: Plus, badge: 'bg-emerald-100 text-emerald-700', dot: 'bg-emerald-500', chip: 'Added' },
  updated: { label: 'Edited', icon: PencilLine, badge: 'bg-blue-100 text-blue-700', dot: 'bg-blue-500', chip: 'Edited' },
  deleted: { label: 'Removed', icon: Trash2, badge: 'bg-red-100 text-red-700', dot: 'bg-red-500', chip: 'Removed' },
};

const ACTION_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'created', label: 'Added' },
  { key: 'updated', label: 'Edited' },
  { key: 'deleted', label: 'Removed' },
];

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
  reason: 'Reason',
};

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

function StatPill({ icon: Icon, label, value, tone }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-1.5">
      <div className={`p-1 rounded-md ${tone}`}>
        <Icon className="w-3.5 h-3.5" />
      </div>
      <div className="leading-tight">
        <p className="text-sm font-semibold">{value}</p>
        <p className="text-[10px] text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

function JobGroupChangeSummary({ edits }) {
  if (!edits || edits.length === 0) return null;
  const added = [];
  const removed = [];
  const edited = [];
  edits.forEach(({ log }) => {
    const name = log.material_name || 'Material';
    if (log.action === 'created') added.push(name);
    else if (log.action === 'deleted') removed.push(name);
    else if (log.action === 'updated') {
      const changes = parseChanges(log);
      if (changes.length) edited.push({ material: name, changes });
    }
  });
  if (!added.length && !removed.length && !edited.length) return null;
  const fmt = (v) => (v === null || v === undefined || v === '') ? '—' : String(v);
  return (
    <div className="rounded-lg border bg-card p-3 space-y-1.5 text-xs">
      <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">Change Summary</p>
      {added.length > 0 && (
        <p className="text-emerald-700"><span className="font-medium">Added:</span> {added.join(', ')}</p>
      )}
      {removed.length > 0 && (
        <p className="text-red-700"><span className="font-medium">Removed:</span> {removed.join(', ')}</p>
      )}
      {edited.length > 0 && (
        <ul className="space-y-1">
          {edited.map((e, i) => (
            <li key={i} className="text-foreground">
              <span className="font-medium">{e.material}</span>
              <span className="text-muted-foreground"> — </span>
              {e.changes.map((c, ci) => (
                <span key={ci}>
                  {ci > 0 && <span className="text-muted-foreground">, </span>}
                  <span className="text-muted-foreground">{FIELD_LABELS[c.field] || c.field}:</span>{' '}
                  <span className="line-through text-muted-foreground">{fmt(c.old)}</span>
                  <span className="text-muted-foreground"> → </span>
                  <span className="font-medium">{fmt(c.new)}</span>
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function JobGroup({ group, actionFilter, quoteByQuoteId }) {
  const [open, setOpen] = useState(group.isLatest);
  const { quote, edits, latest } = group;
  const counts = edits.reduce((acc, e) => {
    acc[e.log.action] = (acc[e.log.action] || 0) + 1;
    return acc;
  }, {});
  const shown = actionFilter === 'all' ? edits : edits.filter(e => e.log.action === actionFilter);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-xl border bg-card shadow-sm overflow-hidden">
      <CollapsibleTrigger asChild>
        <button className="w-full text-left">
          <div className="flex items-center gap-3 p-3 hover:bg-muted/40 transition-colors">
            <ChevronRight className={`w-4 h-4 text-muted-foreground shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} />
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-foreground">{quote.quote_number}</span>
                <span className="text-sm text-muted-foreground truncate">· {quote.customer_name}</span>
                <StatusBadge status={quote.status} />
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {edits.length} edit{edits.length !== 1 ? 's' : ''}
                {counts.created ? ` · ${counts.created} added` : ''}
                {counts.updated ? ` · ${counts.updated} edited` : ''}
                {counts.deleted ? ` · ${counts.deleted} removed` : ''}
                {latest && <> · last {formatDistanceToNow(parseISO(latest), { addSuffix: true })}</>}
                {quote.sales_rep_name ? ` · rep ${quote.sales_rep_name}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Badge className="bg-primary/10 text-primary border-transparent">{shown.length}</Badge>
            </div>
          </div>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="border-t bg-muted/20 p-3 space-y-2">
          <div className="flex justify-end">
            <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
              <Link to={`/quote/${quote.id}`}>Open quote</Link>
            </Button>
          </div>
          <JobGroupChangeSummary edits={shown} />
          {shown.map(({ log }) => (
            <EditRow key={log.id} log={log} quoteByQuoteId={quoteByQuoteId} />
          ))}
          {shown.length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-4">No {ACTION_META[actionFilter]?.label.toLowerCase()} edits on this job.</p>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export default function LatestMaterialEdits() {
  const [quoteFilter, setQuoteFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');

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

  // Group edits by sold job, newest job first.
  const jobGroups = useMemo(() => {
    const byId = {};
    allEdits.forEach(e => {
      const id = e.log.quote_id;
      if (!byId[id]) byId[id] = { quote: e.q, edits: [], latest: null };
      byId[id].edits.push(e);
      if (!byId[id].latest || new Date(e.log.created_date) > new Date(byId[id].latest)) byId[id].latest = e.log.created_date;
    });
    return Object.values(byId).sort((a, b) => new Date(b.latest) - new Date(a.latest));
  }, [allEdits]);

  const visibleGroups = useMemo(() => {
    if (quoteFilter === 'all') return jobGroups;
    return jobGroups.filter(g => g.quote.id === quoteFilter);
  }, [jobGroups, quoteFilter]);

  const totals = useMemo(() => {
    const byAction = { created: 0, updated: 0, deleted: 0 };
    allEdits.forEach(e => { byAction[e.log.action] = (byAction[e.log.action] || 0) + 1; });
    return { jobs: jobGroups.length, edits: allEdits.length, byAction };
  }, [allEdits, jobGroups]);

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
            <span className="text-xs text-muted-foreground">
              {quoteFilter === 'all' ? totals.edits : visibleGroups.reduce((n, g) => n + g.edits.length, 0)} edit(s) · {quoteFilter === 'all' ? totals.jobs : visibleGroups.length} job(s)
            </span>
            <Select value={quoteFilter} onValueChange={setQuoteFilter}>
              <SelectTrigger className="h-9 w-64 text-sm">
                <SelectValue placeholder="All sold jobs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sold jobs ({totals.jobs})</SelectItem>
                {jobGroups.map(g => (
                  <SelectItem key={g.quote.id} value={g.quote.id}>
                    {g.quote.quote_number} — {g.quote.customer_name} ({g.edits.length})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 mt-4">
          <StatPill icon={Users} label="Jobs with edits" value={totals.jobs} tone="bg-primary/10 text-primary" />
          <StatPill icon={Wrench} label="Total edits" value={totals.edits} tone="bg-blue-100 text-blue-700" />
          <StatPill icon={Plus} label="Added" value={totals.byAction.created || 0} tone="bg-emerald-100 text-emerald-700" />
          <StatPill icon={PencilLine} label="Edited" value={totals.byAction.updated || 0} tone="bg-blue-100 text-blue-700" />
          <StatPill icon={Trash2} label="Removed" value={totals.byAction.deleted || 0} tone="bg-red-100 text-red-700" />
        </div>

        <div className="flex items-center gap-1.5 mt-3 pt-3 border-t">
          {ACTION_FILTERS.map(f => (
            <button
              key={f.key}
              onClick={() => setActionFilter(f.key)}
              className={`text-xs px-2.5 py-1 rounded-full font-medium transition-colors ${
                actionFilter === f.key
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:bg-muted/70'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </Card>

      <MaterialEditsBriefing jobGroups={visibleGroups} totals={totals} />

      {visibleGroups.length === 0 ? (
        <Card className="p-10 text-center">
          <Package className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
          <p className="text-sm font-medium">No material edits on sold jobs</p>
          <p className="text-xs text-muted-foreground mt-1">No materials have been changed on a job since it was sold.</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {visibleGroups.map((g, i) => (
            <JobGroup key={g.quote.id} group={{ ...g, isLatest: i === 0 && quoteFilter === 'all' }} actionFilter={actionFilter} quoteByQuoteId={quoteByQuoteId} />
          ))}
        </div>
      )}
    </div>
  );
}