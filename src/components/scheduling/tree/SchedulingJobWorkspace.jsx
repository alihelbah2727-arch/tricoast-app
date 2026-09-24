import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format, differenceInCalendarDays } from 'date-fns';
import {
  CalendarDays, Wrench, Zap, Droplets, Wind, CheckCircle2, Circle, AlertCircle,
  HardHat, Clock, MapPin, FileText, ExternalLink, ArrowRight,
} from 'lucide-react';
import StatusPill from '@/components/StatusPill';
import {
  getJobStartDate, getProjectStage, hasUnassignedTrades, getSchedulingStatus,
} from '@/lib/schedulingCascade';

const TRADE_ICON = {
  Plumbing: Droplets, Electrical: Zap, HVAC: Wind, Custom: Wrench,
  Tile: Wrench, Carpentry: HardHat, Painting: Wrench, Labour: HardHat, Countertops: Wrench, Glass: Wrench,
};

function tradeIcon(trade) {
  return TRADE_ICON[trade] || Wrench;
}

function fmtDate(ds) {
  if (!ds) return '—';
  const d = new Date(ds + 'T12:00:00');
  return Number.isNaN(d.getTime()) ? ds : format(d, 'MMM d');
}
function fmtDateRange(ds) {
  if (!ds) return '—';
  const d = new Date(ds + 'T12:00:00');
  return Number.isNaN(d.getTime()) ? ds : format(d, 'MMM d, yyyy');
}

export default function SchedulingJobWorkspace({ quote, report }) {
  const quoteId = quote?.id;

  const { data: services = [] } = useQuery({
    queryKey: ['sched-tree-services', quoteId],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
    staleTime: 30000,
  });

  const tradeStartDates = quote?.trade_start_dates || {};
  const tradeContractors = quote?.trade_contractors || {};
  const scheduledTrades = useMemo(
    () => Object.entries(tradeStartDates).filter(([, v]) => v),
    [tradeStartDates]
  );

  const startDateStr = useMemo(() => getJobStartDate(quote), [quote]);
  const stage = useMemo(() => getProjectStage(quote, new Set()), [quote]);
  const durationDays = useMemo(() => {
    const dates = scheduledTrades.map(([, v]) => typeof v === 'object' ? v?.date : v).filter(Boolean).sort();
    if (dates.length < 2) return null;
    return differenceInCalendarDays(new Date(dates[dates.length - 1] + 'T12:00:00'), new Date(dates[0] + 'T12:00:00')) + 1;
  }, [scheduledTrades]);

  // Readiness checklist (derived, read-only summary)
  const checklist = useMemo(() => {
    const items = [];
    items.push({ key: 'contract', label: 'Contract signed', done: !!quote?.customer_signature_date });
    items.push({ key: 'p1', label: 'Payment 1 verified', done: !!report?.payment_1_verified });
    items.push({ key: 'trades', label: 'Trades assigned', done: !hasUnassignedTrades(quote || {}) });
    items.push({ key: 'scope', label: 'Scope line items', done: services.length > 0 });
    items.push({ key: 'start', label: 'Start date set', done: !!startDateStr });
    return items;
  }, [quote, report, services, startDateStr]);
  const readinessPct = Math.round((checklist.filter(i => i.done).length / checklist.length) * 100);

  if (!quote) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center p-10">
        <div className="p-4 rounded-2xl bg-muted/40 mb-4">
          <CalendarDays className="w-10 h-10 text-muted-foreground/50" />
        </div>
        <p className="text-sm font-medium text-foreground">Select a job from the tree</p>
        <p className="text-xs text-muted-foreground mt-1">Its timeline, trades, checklist and scope appear here.</p>
      </div>
    );
  }

  // Timeline track — earliest → latest scheduled trade date
  const allDates = scheduledTrades.map(([, v]) => typeof v === 'object' ? v?.date : v).filter(Boolean).sort();
  const hasTimeline = allDates.length >= 1;

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b bg-gradient-to-b from-muted/30 to-transparent shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-full">{stage}</span>
              <StatusPill status={quote.status} />
            </div>
            <h2 className="text-xl font-bold tracking-tight text-foreground truncate">{quote.customer_name}</h2>
            <div className="flex items-center gap-2 mt-1.5 text-xs text-muted-foreground">
              <span className="font-mono">{quote.quote_number}</span>
              {quote.renovation_type && <><span>·</span><span>{quote.renovation_type}</span></>}
            </div>
          </div>
          <div className="shrink-0 flex flex-col items-end gap-1">
            <a href={`/quote/${quote.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
              Open Quote <ExternalLink className="w-3 h-3" />
            </a>
            {getSchedulingStatus(quote, new Set()) && (
              <span className="text-[10px] text-muted-foreground">{getSchedulingStatus(quote, new Set())}</span>
            )}
          </div>
        </div>
      </div>

      {/* Scrollable content */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {/* Summary metrics */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border bg-card p-3">
            <div className="text-[10px] text-muted-foreground font-medium">Start date</div>
            <div className="text-lg font-bold mt-1 text-foreground">{fmtDate(startDateStr)}</div>
          </div>
          <div className="rounded-xl border bg-card p-3">
            <div className="text-[10px] text-muted-foreground font-medium">Duration</div>
            <div className="text-lg font-bold mt-1 text-foreground">{durationDays != null ? `${durationDays}d` : '—'}</div>
          </div>
          <div className="rounded-xl border bg-card p-3">
            <div className="text-[10px] text-muted-foreground font-medium">Readiness</div>
            <div className={`text-lg font-bold mt-1 ${readinessPct === 100 ? 'text-emerald-600' : readinessPct >= 60 ? 'text-amber-600' : 'text-red-600'}`}>{readinessPct}%</div>
          </div>
        </div>

        {/* Project Timeline */}
        <div className="rounded-xl border bg-card overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b">
            <span className="text-xs font-semibold text-foreground">Project Timeline</span>
            <span className="text-[10px] text-muted-foreground">{hasTimeline ? `${fmtDateRange(allDates[0])} — ${fmtDateRange(allDates[allDates.length - 1])}` : 'No dates set'}</span>
          </div>
          <div className="p-4">
            {hasTimeline ? (
              <div>
                <div className="flex justify-between text-[10px] text-muted-foreground mb-2">
                  <span>{fmtDate(allDates[0])}</span>
                  {allDates.length > 1 && <span>{fmtDate(allDates[allDates.length - 1])}</span>}
                </div>
                <div className="relative h-2 rounded-full bg-muted">
                  <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-teal-400 to-teal-600" style={{ width: '100%' }} />
                  {scheduledTrades.map(([trade, v], i) => {
                    const ds = typeof v === 'object' ? v?.date : v;
                    if (!ds || allDates.length < 2) return null;
                    const span = differenceInCalendarDays(new Date(allDates[allDates.length - 1] + 'T12:00:00'), new Date(allDates[0] + 'T12:00:00')) || 1;
                    const pos = (differenceInCalendarDays(new Date(ds + 'T12:00:00'), new Date(allDates[0] + 'T12:00:00')) / span) * 100;
                    return <span key={trade} className="absolute -top-1 w-3 h-3 rounded-full bg-white border-[3px] border-teal-600 shadow-sm" style={{ left: `calc(${pos}% - 6px)` }} title={`${trade} · ${fmtDateRange(ds)}`} />;
                  })}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-[10px] text-muted-foreground">
                  {scheduledTrades.map(([trade]) => <span key={trade} className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-teal-500" />{trade}</span>)}
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">No trade dates scheduled yet.</p>
            )}
          </div>
        </div>

        {/* Trades */}
        <div className="rounded-xl border bg-card overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b">
            <span className="text-xs font-semibold text-foreground">Trades</span>
            <span className="text-[10px] text-muted-foreground">{scheduledTrades.length} scheduled</span>
          </div>
          <div className="grid grid-cols-2 gap-2 p-3">
            {scheduledTrades.length === 0 ? (
              <div className="col-span-2 text-xs text-muted-foreground italic py-3 text-center">No trades scheduled.</div>
            ) : scheduledTrades.map(([trade, v]) => {
              const date = typeof v === 'object' ? v?.date : v;
              const type = typeof v === 'object' ? v?.type : 'tentative';
              const contractor = tradeContractors[trade];
              const Icon = tradeIcon(trade);
              return (
                <div key={trade} className="flex items-center gap-2.5 rounded-lg border bg-muted/20 p-2.5">
                  <div className="w-7 h-7 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-foreground truncate">{trade}</div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">{fmtDate(date)} · <span className={type === 'confirmed' ? 'text-emerald-600' : 'text-amber-600'}>{type}</span></div>
                    {contractor && <div className="text-[10px] text-teal-700 truncate flex items-center gap-0.5 mt-0.5"><HardHat className="w-2.5 h-2.5" />{contractor}</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Scheduling Checklist */}
        <div className="rounded-xl border bg-card overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b">
            <span className="text-xs font-semibold text-foreground">Scheduling Checklist</span>
            <span className="text-[10px] text-muted-foreground">{checklist.filter(i => i.done).length} of {checklist.length} complete</span>
          </div>
          <div className="px-4 py-1.5">
            {checklist.map(item => (
              <div key={item.key} className="flex items-center gap-2.5 py-2 border-b last:border-0 text-xs text-foreground">
                {item.done
                  ? <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  : <Circle className="w-4 h-4 text-muted-foreground/40 shrink-0" />}
                <span className="flex-1">{item.label}</span>
                <span className={`text-[10px] ${item.done ? 'text-emerald-600' : 'text-muted-foreground'}`}>{item.done ? 'Complete' : 'Pending'}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Scope Details */}
        <div className="rounded-xl border bg-card overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b">
            <span className="text-xs font-semibold text-foreground">Scope Details ({services.length} items)</span>
            <span className="text-[10px] text-muted-foreground">{quote.renovation_type || ''}</span>
          </div>
          <div className="px-4 py-1.5">
            {services.length === 0 ? (
              <p className="text-xs text-muted-foreground italic py-3">No scope items.</p>
            ) : services.map(s => (
              <div key={s.id} className="flex items-center justify-between gap-2 py-2 border-b last:border-0 text-xs">
                <span className="text-foreground truncate flex-1">{s.line_item_name}</span>
                <span className="text-[10px] bg-teal-50 text-teal-700 rounded px-1.5 py-0.5 font-medium shrink-0">{s.service_type || s.category || 'Custom'}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Conflicts / notes */}
        {quote.scope_change_for_scheduling && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Scope changed after sold</p>
              {quote.scope_change_for_scheduling_note && <p className="text-amber-700 mt-0.5">{quote.scope_change_for_scheduling_note}</p>}
            </div>
          </div>
        )}
        {quote.after_sold_notes && (
          <div className="rounded-xl border bg-muted/20 p-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">After-Sold Notes</p>
            <p className="text-xs text-foreground whitespace-pre-wrap">{quote.after_sold_notes}</p>
          </div>
        )}
      </div>
    </div>
  );
}