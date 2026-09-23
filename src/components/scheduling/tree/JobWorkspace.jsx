import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format, differenceInCalendarDays } from 'date-fns';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import StatusPill from '@/components/StatusPill';
import JobSchedulePanel from '@/components/scheduling/JobSchedulePanel';
import JobMessagingThread from '@/components/scheduling/JobMessagingThread';
import JobTaskScheduler from '@/components/scheduling/tree/JobTaskScheduler';
import {
  CalendarClock, CheckCircle2, AlertTriangle, HardHat, MessageSquare,
  ClipboardList, ListTree, Activity, ExternalLink, MapPin, User, Wrench, ShieldCheck,
} from 'lucide-react';
import { getJobStartDate, getConflictReasons, hasUnassignedTrades, getAssignedContractors } from '@/lib/schedulingCascade';
import {
  computeJobChecklist, computeReadiness, isReadyToStart, readinessBand, STATUS_META, getApplicableTrades,
} from '@/lib/schedulingReadiness';

const TABS = [
  { id: 'overview',   label: 'Overview',          icon: ListTree },
  { id: 'checklist',  label: 'Scheduling Checklist', icon: CheckCircle2 },
  { id: 'calendar',   label: 'Calendar',          icon: CalendarClock },
  { id: 'gantt',      label: 'Timeline / Gantt',   icon: ClipboardList },
  { id: 'trades',     label: 'Trades & Contractors', icon: HardHat },
  { id: 'comms',      label: 'Communications',     icon: MessageSquare },
  { id: 'conflicts',  label: 'Conflicts & Risks',  icon: AlertTriangle },
  { id: 'activity',   label: 'Activity History',   icon: Activity },
];

function Info({ label, value, icon: Icon }) {
  if (!value && value !== 0) return null;
  return (
    <div className="flex items-start gap-2 py-1.5 border-b last:border-0">
      {Icon && <Icon className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" />}
      <span className="text-xs text-muted-foreground shrink-0 w-32">{label}</span>
      <span className="text-xs font-medium text-right flex-1 min-w-0 break-words">{value}</span>
    </div>
  );
}

export default function JobWorkspace({ quote, report, materialOrder, materialLineItems, onOpenFull, user }) {
  const [tab, setTab] = useState('overview');
  const quoteId = quote?.id;

  const { data: scheduleTasks = [] } = useQuery({
    queryKey: ['job-tasks', quoteId], queryFn: () => base44.entities.ScheduleTask.filter({ quote_id: quoteId }), enabled: !!quoteId, staleTime: 60000,
  });
  const { data: serviceLineItems = [] } = useQuery({
    queryKey: ['job-services', quoteId], queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: quoteId }), enabled: !!quoteId, staleTime: 60000,
  });
  const { data: activityLogs = [] } = useQuery({
    queryKey: ['job-activity', quoteId], queryFn: () => base44.entities.QuoteActivityLog.filter({ quote_id: quoteId }, '-created_date', 50), enabled: !!quoteId,
  });

  const ctx = useMemo(() => ({ report, materialOrder, materialLineItems, scheduleTasks, serviceLineItems }), [report, materialOrder, materialLineItems, scheduleTasks, serviceLineItems]);
  const checklist = useMemo(() => computeJobChecklist(quote, ctx), [quote, ctx]);
  const readiness = useMemo(() => computeReadiness(checklist), [checklist]);
  const ready = useMemo(() => isReadyToStart(quote, ctx), [quote, ctx]);
  const conflicts = useMemo(() => getConflictReasons(quote), [quote]);
  const startDate = getJobStartDate(quote);
  const daysUntil = startDate ? differenceInCalendarDays(new Date(startDate + 'T12:00:00'), new Date()) : null;
  const band = readinessBand(readiness.pct, ready, conflicts.length > 0, scheduleTasks.length > 0 || Object.keys(quote?.trade_contractors || {}).length > 0);
  const contractors = getAssignedContractors(quote);
  const applicableTrades = useMemo(() => getApplicableTrades(quote, serviceLineItems, scheduleTasks), [quote, serviceLineItems, scheduleTasks]);
  const tc = quote?.trade_contractors || {};

  if (!quote) return <div className="flex items-center justify-center h-full text-sm text-muted-foreground p-10">Select a job from the tree to open its scheduling workspace.</div>;

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Sticky job header */}
      <div className="shrink-0 border-b bg-card px-4 py-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className="text-xs font-mono text-muted-foreground">{quote.quote_number}</span>
              <StatusPill status={quote.status} />
              {ready && <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full"><ShieldCheck className="w-3 h-3" />Ready to Start</span>}
            </div>
            <h2 className="text-base font-bold truncate">{quote.customer_name}</h2>
            <p className="text-xs text-muted-foreground truncate">{quote.renovation_type}{quote.customer_address ? ` · ${quote.customer_address}` : ''}</p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right">
              <div className={`text-2xl font-bold leading-none ${band.ring}`}>{readiness.pct}%</div>
              <div className={`text-[10px] font-semibold ${band.color} px-1.5 py-0.5 rounded-full inline-block mt-1`}>{band.label}</div>
            </div>
            <Button size="sm" variant="outline" className="gap-1" onClick={onOpenFull}><ExternalLink className="w-3.5 h-3.5" />Full Job</Button>
          </div>
        </div>
        {/* Tabs */}
        <div className="flex gap-1 flex-wrap mt-3 -mb-3">
          {TABS.map(t => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border-b-2 -mb-px transition-colors whitespace-nowrap ${active ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
                <Icon className="w-3.5 h-3.5" />{t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab body */}
      <div className="flex-1 overflow-y-auto p-4 min-h-0">
        {tab === 'overview' && (
          <div className="space-y-4 max-w-2xl">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Card className="p-3"><div className="text-[10px] text-muted-foreground uppercase">Start date</div><div className="text-sm font-semibold">{startDate ? format(new Date(startDate + 'T12:00:00'), 'MMM d, yyyy') : '—'}</div></Card>
              <Card className="p-3"><div className="text-[10px] text-muted-foreground uppercase">Days to start</div><div className={`text-sm font-semibold ${daysUntil !== null && daysUntil < 0 ? 'text-rose-600' : daysUntil !== null && daysUntil <= 14 ? 'text-amber-600' : ''}`}>{daysUntil === null ? '—' : daysUntil < 0 ? `${Math.abs(daysUntil)}d overdue` : `${daysUntil}d`}</div></Card>
              <Card className="p-3"><div className="text-[10px] text-muted-foreground uppercase">Outstanding tasks</div><div className="text-sm font-semibold">{readiness.applicable - readiness.complete}</div></Card>
              <Card className="p-3"><div className="text-[10px] text-muted-foreground uppercase">Conflicts</div><div className={`text-sm font-semibold ${conflicts.length ? 'text-red-600' : ''}`}>{conflicts.length}</div></Card>
            </div>
            <Card className="p-4">
              <Info label="Customer" value={quote.customer_name} icon={User} />
              <Info label="Address" value={quote.customer_address} icon={MapPin} />
              <Info label="Project type" value={quote.renovation_type} icon={Wrench} />
              <Info label="Territory" value={quote.region || 'Unassigned'} icon={MapPin} />
              <Info label="Consultant" value={quote.sales_rep_name} icon={User} />
              <Info label="Project Manager" value={quote.project_manager_name || 'Unassigned'} icon={User} />
              <Info label="Contractor(s)" value={contractors.join(', ') || 'Unassigned'} icon={HardHat} />
              <Info label="Tentative start" value={quote.trade_start_dates && Object.values(quote.trade_start_dates).some(Boolean) ? 'Yes' : 'No'} icon={CalendarClock} />
              <Info label="Confirmed start" value={quote.job_start_date ? format(new Date(quote.job_start_date + 'T12:00:00'), 'MMM d, yyyy') : '—'} icon={CalendarClock} />
              <Info label="Delivery date" value={quote.customer_delivery_date ? format(new Date(quote.customer_delivery_date + 'T12:00:00'), 'MMM d, yyyy') : '—'} icon={CalendarClock} />
              <Info label="Purchasing" value={materialOrder ? (materialOrder.po_email_sent_date ? 'PO sent' : 'Pending') : (materialLineItems.length ? 'Not ordered' : 'No online materials')} icon={Wrench} />
            </Card>
          </div>
        )}

        {tab === 'checklist' && (
          <div className="space-y-4 max-w-3xl">
            <div className="flex items-center gap-3">
              <div className="relative w-14 h-14 shrink-0">
                <svg className="w-14 h-14 -rotate-90" viewBox="0 0 36 36">
                  <circle cx="18" cy="18" r="15" fill="none" stroke="hsl(var(--muted))" strokeWidth="4" />
                  <circle cx="18" cy="18" r="15" fill="none" className={band.ring} strokeWidth="4" strokeDasharray={`${readiness.pct * 0.942} 94.2`} />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-xs font-bold">{readiness.pct}%</span>
              </div>
              <div className="text-sm">
                <p className="font-semibold">{ready ? 'Ready to Start' : 'Not ready to start'}</p>
                <p className="text-xs text-muted-foreground">{readiness.complete}/{readiness.applicable} applicable checklist items complete</p>
              </div>
            </div>
            {checklist.sections.map(sec => {
              const items = sec.items;
              const done = items.filter(i => i.status === 'complete').length;
              return (
                <Card key={sec.key} className="p-3">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-sm font-semibold">{sec.label}</h4>
                    <span className="text-xs text-muted-foreground">{done}/{items.filter(i => i.status !== 'not_applicable').length}</span>
                  </div>
                  <div className="space-y-1">
                    {items.map(it => {
                      const meta = STATUS_META[it.status] || STATUS_META.not_started;
                      return (
                        <div key={it.key} className="flex items-start gap-2 py-1">
                          <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${meta.dot}`} />
                          <div className="flex-1 min-w-0">
                            <p className={`text-xs ${it.status === 'complete' ? 'text-foreground' : 'text-muted-foreground'}`}>{it.label}</p>
                            {it.note && <p className="text-[11px] text-muted-foreground/80">{it.note}</p>}
                          </div>
                          <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border shrink-0 ${meta.color}`}>{meta.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {tab === 'calendar' && (
          <div className="bg-card border rounded-xl p-3">
            <JobTaskScheduler quote={quote} tasks={scheduleTasks} materialLineItems={materialLineItems} user={user} />
          </div>
        )}

        {tab === 'gantt' && (
          <div className="bg-card border rounded-xl p-3">
            <JobSchedulePanel quote={quote} />
          </div>
        )}

        {tab === 'trades' && (
          <div className="space-y-2 max-w-2xl">
            <Card className="p-3">
              <h4 className="text-sm font-semibold mb-2">Trade Assignments</h4>
              <div className="space-y-1">
                {applicableTrades.map(td => {
                  const assigned = td.applicable ? (tc[td.key] || (td.key === 'General' && contractors.length ? contractors[0] : '')) : null;
                  return (
                    <div key={td.key} className="flex items-center justify-between py-1 border-b last:border-0">
                      <span className="text-xs">{td.label}</span>
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${td.applicable ? (assigned ? 'bg-emerald-100 text-emerald-700' : 'bg-orange-100 text-orange-700') : 'bg-muted text-muted-foreground'}`}>
                        {td.applicable ? (assigned || 'Unassigned') : 'N/A'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </Card>
            <Card className="p-3">
              <h4 className="text-sm font-semibold mb-2">Scheduled Trade Start Dates</h4>
              {Object.keys(quote.trade_start_dates || {}).filter(t => quote.trade_start_dates[t]).length === 0
                ? <p className="text-xs text-muted-foreground italic">No trades scheduled yet.</p>
                : <div className="space-y-1">
                    {Object.entries(quote.trade_start_dates).filter(([, v]) => v).map(([trade, entry]) => {
                      const d = typeof entry === 'object' ? entry.date : entry;
                      const type = typeof entry === 'object' ? entry.type : 'tentative';
                      return (
                        <div key={trade} className="flex items-center justify-between text-xs py-1 border-b last:border-0">
                          <span className="font-medium">{trade}</span>
                          <div className="flex items-center gap-2"><span>{d}</span><span className={`px-1.5 py-0.5 rounded-full text-xs ${type === 'confirmed' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{type}</span></div>
                        </div>
                      );
                    })}
                  </div>}
            </Card>
          </div>
        )}

        {tab === 'comms' && (
          <div className="max-w-2xl">
            <JobMessagingThread quoteId={quoteId} quoteNumber={quote.quote_number} />
          </div>
        )}

        {tab === 'conflicts' && (
          <div className="space-y-2 max-w-2xl">
            {conflicts.length === 0 ? (
              <Card className="p-6 text-center text-sm text-muted-foreground"><CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-2" />No scheduling conflicts detected.</Card>
            ) : conflicts.map(c => (
              <Card key={c.key} className="p-3 border-red-200 bg-red-50/40">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                  <div><p className="text-sm font-semibold text-red-800">{c.label}</p>{c.detail && <p className="text-xs text-red-700/80 mt-0.5">{c.detail}</p>}</div>
                </div>
              </Card>
            ))}
            <Card className="p-3">
              <h4 className="text-sm font-semibold mb-2">Risk Items</h4>
              <div className="space-y-1">
                {checklist.sections.find(s => s.key === 'exceptions').items.filter(i => i.status === 'blocked').length === 0
                  ? <p className="text-xs text-muted-foreground italic">No blocked risk items.</p>
                  : checklist.sections.find(s => s.key === 'exceptions').items.filter(i => i.status === 'blocked').map(it => (
                      <div key={it.key} className="flex items-center gap-2 py-1 text-xs"><span className="w-2 h-2 rounded-full bg-red-500" /><span>{it.label}</span></div>
                    ))}
              </div>
            </Card>
          </div>
        )}

        {tab === 'activity' && (
          <div className="max-w-2xl space-y-1.5">
            {activityLogs.length === 0 ? <p className="text-xs text-muted-foreground italic">No activity recorded.</p>
              : activityLogs.map(log => (
                <div key={log.id} className="flex items-start gap-2.5 py-1.5 border-b last:border-0">
                  <span className="shrink-0 text-xs font-medium px-2 py-0.5 rounded-full bg-muted text-muted-foreground">{log.action.replace(/_/g, ' ')}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-foreground">{log.description}</p>
                    <p className="text-[11px] text-muted-foreground">{log.actor_name || log.actor_email}{log.created_date ? ` · ${format(new Date(log.created_date), 'MMM d, h:mm a')}` : ''}</p>
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}