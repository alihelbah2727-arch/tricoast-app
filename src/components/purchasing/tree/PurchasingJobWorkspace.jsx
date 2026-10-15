import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronRight, ExternalLink, CheckCircle2, Circle, AlertTriangle, ShieldCheck, Truck, Clock } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { CHECKLIST_SECTIONS, ITEM_STATUSES, readinessColor, daysUntilStart, getJobStartDate } from '@/lib/purchasingChecklist';
import { CHECKLIST_STEPS } from '@/components/purchasing/PurchasingChecklist';
import { computePurchasingChecklistSteps } from '@/lib/purchasingChecklistSteps';
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from '@/components/ui/tooltip';
import JobOrdersPanel from './JobOrdersPanel';
import JobAttachmentsPanel from './JobAttachmentsPanel';
import PoIframeModal from './PoIframeModal';
import JobDiscussionPanel from '@/components/shared/JobDiscussionPanel';

const STATUS_META = {
  not_started: { label: 'Not Started', cls: 'bg-muted text-muted-foreground' },
  in_progress: { label: 'In Progress', cls: 'bg-blue-50 text-blue-700 border border-blue-200' },
  waiting: { label: 'Waiting', cls: 'bg-amber-50 text-amber-700 border border-amber-200' },
  blocked: { label: 'Blocked', cls: 'bg-red-50 text-red-700 border border-red-200' },
  complete: { label: 'Complete', cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200' },
  n_a: { label: 'N/A', cls: 'bg-slate-100 text-slate-500' },
};

function StatusPill({ status }) {
  const m = STATUS_META[status] || STATUS_META.not_started;
  return <span className={`text-[10px] font-medium rounded-full px-2 py-0.5 ${m.cls}`}>{m.label}</span>;
}

function ReadinessBar({ pct, readyForStart, completedCount, totalCount, effective }) {
  const c = readinessColor(pct);
  const bar = { emerald: 'bg-emerald-500', blue: 'bg-blue-500', amber: 'bg-amber-500', red: 'bg-red-500' }[c];
  const trigger = (
    <div className="flex-1 flex items-center gap-3 cursor-help">
      <div className="flex-1 h-2.5 rounded-full bg-muted overflow-hidden">
        <div className={`h-full ${bar} transition-all`} style={{ width: `${pct}%` }} />
      </div>
      {completedCount != null && totalCount != null && (
        <span className="text-xs font-medium text-muted-foreground tabular-nums whitespace-nowrap">{completedCount}/{totalCount}</span>
      )}
      <span className="text-sm font-bold w-10 text-right tabular-nums">{pct}%</span>
    </div>
  );
  return (
    <div className="flex items-center gap-3">
      {effective ? (
        <TooltipProvider delayDuration={150} skipDelayDuration={0}>
          <Tooltip>
            <TooltipTrigger asChild>{trigger}</TooltipTrigger>
            <TooltipContent side="bottom" align="start" className="max-w-xs p-0 bg-card text-card-foreground border shadow-lg">
              <div className="px-3 py-2 border-b border-border">
                <div className="text-xs font-semibold">Material Orders Checklist</div>
                <div className="text-[10px] text-muted-foreground">{completedCount}/{totalCount} steps complete</div>
              </div>
              <ul className="py-1">
                {CHECKLIST_STEPS.map(s => {
                  const done = !!effective[s.key];
                  return (
                    <li key={s.key} className="flex items-center gap-2 px-3 py-1">
                      {done
                        ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        : <Circle className="w-3.5 h-3.5 text-muted-foreground/40 shrink-0" />}
                      <span className={`text-xs ${done ? 'text-foreground' : 'text-muted-foreground'}`}>{s.label}</span>
                    </li>
                  );
                })}
              </ul>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : trigger}
      {readyForStart ? (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
          <ShieldCheck className="w-3.5 h-3.5" /> Ready for Start
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">
          <AlertTriangle className="w-3.5 h-3.5" /> Not Ready
        </span>
      )}
    </div>
  );
}

function ChecklistItem({ item, canEdit, onSave }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ status: item.status, assignee: item.assignee, dueDate: item.dueDate, notes: item.notes });

  const save = () => {
    onSave(item.key, draft);
    setEditing(false);
  };

  return (
    <div className="flex items-start gap-2.5 py-2 border-b border-border/40 last:border-0">
      <div className="pt-0.5 shrink-0">
        {item.status === 'complete' ? <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          : item.exception && item.status === 'blocked' ? <AlertTriangle className="w-4 h-4 text-red-500" />
          : <Circle className="w-4 h-4 text-muted-foreground/40" />}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-xs font-medium ${item.status === 'complete' ? 'text-foreground' : 'text-muted-foreground'}`}>{item.label}</span>
          <StatusPill status={item.status} />
          {item.auto && item.status === 'complete' && <span className="text-[9px] text-emerald-600">auto</span>}
          {item.manual && !item.auto && <span className="text-[9px] text-amber-600">manual</span>}
        </div>
        <div className="text-[11px] text-muted-foreground mt-0.5 space-y-0.5">
          {item.assignee && <div>Assigned to: {item.assignee}</div>}
          {item.dueDate && <div>Due: {item.dueDate}</div>}
          {item.completionDate && <div>Completed: {item.completionDate}</div>}
          {item.notes && <div className="italic">"{item.notes}"</div>}
          {item.lastUpdatedBy && <div className="text-[10px] opacity-70">Updated by {item.lastUpdatedBy}{item.lastUpdatedAt ? ` · ${new Date(item.lastUpdatedAt).toLocaleDateString()}` : ''}</div>}
        </div>
        {editing && (
          <div className="mt-2 space-y-1.5 rounded-md border border-border p-2 bg-muted/20">
            <div className="flex flex-wrap gap-2">
              <select className="h-7 text-xs rounded border border-input px-1.5" value={draft.status} onChange={e => setDraft(d => ({ ...d, status: e.target.value }))}>
                {ITEM_STATUSES.map(s => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
              </select>
              <Input placeholder="Assignee" className="h-7 text-xs flex-1 min-w-[120px]" value={draft.assignee} onChange={e => setDraft(d => ({ ...d, assignee: e.target.value }))} />
              <Input type="date" className="h-7 text-xs w-[150px]" value={draft.dueDate} onChange={e => setDraft(d => ({ ...d, dueDate: e.target.value }))} />
            </div>
            <Textarea placeholder="Notes…" className="text-xs min-h-[50px]" value={draft.notes} onChange={e => setDraft(d => ({ ...d, notes: e.target.value }))} />
            <div className="flex gap-2">
              <Button size="sm" className="h-7 text-xs" onClick={save}>Save</Button>
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          </div>
        )}
      </div>
      {canEdit && !editing && (
        <button onClick={() => { setDraft({ status: item.status, assignee: item.assignee, dueDate: item.dueDate, notes: item.notes }); setEditing(true); }} className="text-[11px] text-primary hover:underline shrink-0 pt-0.5">
          Edit
        </button>
      )}
    </div>
  );
}

function Section({ section, checklist, canEdit, onSave }) {
  const [open, setOpen] = useState(section.key === 'readiness');
  const items = checklist.items.filter(i => i.section === section.key);
  const done = items.filter(i => i.status === 'complete' || i.status === 'n_a').length;
  const blocked = items.filter(i => i.status === 'blocked').length;
  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <button className="w-full flex items-center gap-2 px-3 py-2 hover:bg-muted/30 transition-colors text-left" onClick={() => setOpen(o => !o)}>
        {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
        <span className="font-semibold text-sm flex-1">{section.label}</span>
        {blocked > 0 && <span className="text-[10px] text-red-700 bg-red-50 border border-red-200 rounded px-1.5 py-0.5">{blocked} blocked</span>}
        <span className="text-xs text-muted-foreground">{done}/{items.length}</span>
      </button>
      {open && (
        <div className="px-3 pb-2">
          {items.map(item => (
            <ChecklistItem key={item.key} item={item} canEdit={canEdit} onSave={onSave} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function PurchasingJobWorkspace({ job, canEdit, onSaveOverride, orders, childOrders = [], childQuoteByOrder = {} }) {
  const navigate = useNavigate();
  const [poIframe, setPoIframe] = useState(null);
  const openPo = (path, title) => setPoIframe({ url: `${path}${path.includes('?') ? '&' : '?'}embedded=1`, title });
  if (!job) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center text-muted-foreground p-8">
        <Circle className="w-10 h-10 text-muted-foreground/30 mb-3" />
        <p className="text-sm">Select a job from the tree to see its purchasing checklist.</p>
      </div>
    );
  }
  const { quote: q, checklist } = job;
  const start = getJobStartDate(q);
  const days = daysUntilStart(q);
  const contractors = (q.trade_contractors && Object.values(q.trade_contractors).filter(Boolean)) || [];

  // Progress bar reflects the 9-step Material Orders checklist (the same steps
  // shown in the Material Orders tab), not the 8-section purchasing readiness.
  const moChecklist = computePurchasingChecklistSteps({
    quote: q,
    report: job.report,
    materialOrder: orders[0],
    materialLineItems: job.lineItems,
    roughMaterialLists: job.roughLists,
  });

  return (
    <div className="flex flex-col h-full">
      {/* Sticky header */}
      <div className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b pb-3 mb-3 pt-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground">{q.quote_number || '—'}</span>
              <h3 className="font-bold text-base truncate">{q.customer_name}</h3>
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">
              {q.renovation_type}{q.customer_address ? ` · ${q.customer_address}` : ''}
              {childOrders.length > 0 && (
                <span className="ml-2 inline-flex items-center gap-1 text-primary/80 font-medium">
                  +{childOrders.length} add-on PO{childOrders.length !== 1 ? 's' : ''}
                </span>
              )}
            </div>
          </div>
          <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={() => openPo(`/material-order/${q.id}`, `PO · ${q.customer_name}`)}>
            <ExternalLink className="w-3.5 h-3.5" /> PO Page
          </Button>
        </div>
        {/* Meta grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2.5 text-xs">
          <div><span className="text-muted-foreground">Consultant:</span> <span className="font-medium">{q.sales_rep_name || '—'}</span></div>
          <div><span className="text-muted-foreground">PM:</span> <span className="font-medium">{q.project_manager_name || '—'}</span></div>
          <div><span className="text-muted-foreground">Contractor:</span> <span className="font-medium truncate">{contractors[0] || '—'}{contractors.length > 1 ? ` +${contractors.length - 1}` : ''}</span></div>
          <div><span className="text-muted-foreground">Start:</span> <span className={`font-medium ${days !== null && days < 0 ? 'text-red-600' : ''}`}>{start || '—'}{days !== null ? ` (${days < 0 ? `${Math.abs(days)}d late` : `${days}d`})` : ''}</span></div>
        </div>
        {(q.customer_delivery_date || q.customer_delivery_time || q.customer_delivery_instructions) && (
          <div className="mt-2 flex items-start gap-2 text-xs">
            <Truck className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
            <div className="min-w-0">
              <span className="text-muted-foreground">Delivery (set by Scheduling): </span>
              <span className="font-medium">{q.customer_delivery_date || '—'}</span>
              {q.customer_delivery_time && (
                <span className="inline-flex items-center gap-1 ml-2">
                  <Clock className="w-3 h-3 text-muted-foreground" />
                  <span className="font-medium">{q.customer_delivery_time}</span>
                </span>
              )}
              {q.customer_delivery_instructions && (
                <div className="text-muted-foreground italic mt-0.5">"{q.customer_delivery_instructions}"</div>
              )}
            </div>
          </div>
        )}
        <div className="mt-2.5">
          <ReadinessBar
            pct={moChecklist.pct}
            readyForStart={moChecklist.allDone}
            completedCount={moChecklist.completedCount}
            totalCount={CHECKLIST_STEPS.length}
            effective={moChecklist.effective}
          />
        </div>
      </div>

      {/* Exceptions banner */}
      {checklist.exceptions > 0 && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
          <span className="text-xs text-red-700 font-medium">{checklist.exceptions} blocking exception(s) — see Exceptions section.</span>
        </div>
      )}

      {/* Sections */}
      <div className="space-y-2 overflow-y-auto pr-1">
        {CHECKLIST_SECTIONS.map(section => (
          <Section key={section.key} section={section} checklist={checklist} canEdit={canEdit} onSave={onSaveOverride} />
        ))}
        <JobOrdersPanel
          orders={orders}
          childOrders={childOrders}
          childQuoteByOrder={childQuoteByOrder}
          onEdit={(id) => {
            const allOrders = [...orders, ...childOrders];
            openPo(`/material-order-edit/${id}`, `Edit PO · ${allOrders.find(o => o.id === id)?.order_number || ''}`);
          }}
        />
        <JobAttachmentsPanel orders={orders} quoteId={q.id} quoteNumber={q.quote_number} canEdit={canEdit} />
        <JobDiscussionPanel quoteId={q.id} />
      </div>
      <PoIframeModal url={poIframe?.url} title={poIframe?.title} onClose={() => setPoIframe(null)} />
    </div>
  );
}