import React, { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Send, Wrench, CalendarClock, HardHat, AlertTriangle,
  CheckCircle2, Clock, MapPin, Package, ChevronRight, Hammer,
} from 'lucide-react';
import StatusPill from '@/components/StatusPill';
import DailyActivityOverview from '@/components/scheduling/DailyActivityOverview';
import JobScheduleFields from '@/components/scheduling/tree/JobScheduleFields';
import SchedulingEmailActions from '@/components/scheduling/SchedulingEmailActions';
import SideBySideCompare from '@/components/scheduling/tree/SideBySideCompare';
import { Combobox } from '@/components/ui/combobox';
import { Pin, PinOff, Archive } from 'lucide-react';
import { getConflictReasons, getAssignedContractors } from '@/lib/schedulingCascade';
import ArchiveJobDialog from '@/components/scheduling/tree/ArchiveJobDialog';
import AfsChangesCard from '@/components/scheduling/AfsChangesCard';
import ScopeChangePanel from '@/components/shared/ScopeChangePanel';

const PIN_KEY = 'scheduling-compare-pinned';

const VIEWS = [
  { id: 'detail', label: 'Detail' },
];

function InfoRow({ label, value }) {
  if (!value) return null;
  return (
    <div className="flex justify-between gap-3 py-1.5 border-b last:border-0">
      <span className="text-xs text-muted-foreground shrink-0">{label}</span>
      <span className="text-xs font-medium text-right">{value}</span>
    </div>
  );
}

function JobDetail({ job, allQuotes, materialEtaByQuote, paymentUrgency, p1Verified, p2Verified, onOpenScope, onSendScopes, onSchedule, onOpenFullDrawer, onScheduleOpen, onSendGeneralLabour, pinnedJob, onPinCurrent, onClearPin, onArchive }) {
  const q = job.quote;
  const tradeStarts = q.trade_start_dates || {};
  const contractors = getAssignedContractors(q);
  const conflicts = getConflictReasons(q);
  const eta = materialEtaByQuote[q.id] || { total: 0, withEta: 0, delivered: 0 };
  const urgency = paymentUrgency[q.id];
  const inStockCount = (job.materials || []).filter(m => m.source === 'Stock').length;
  // Required materials sent/delivered counts for the Materials ETA card.
  // `sent` mirrors the tree-row badge (PO-sent + received + online-delivered).
  // `delivered` is the subset actually received on site or online-delivered.
  const requiredMats = (job.materials || []).filter(m => m.material && !m.is_optional);
  const sentCount = job.materialsProgress?.delivered ?? 0;
  const sentRequired = job.materialsProgress?.required ?? requiredMats.length;
  const deliveredCount = requiredMats.filter(m => m.received_on_site || m.online_order_status === 'Delivered').length;

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold text-primary">{q.quote_number}</span>
              <span className="text-base font-semibold truncate">{q.customer_name}</span>
              {q.parent_quote_id && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-semibold">Add-On</span>}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {q.renovation_type || '—'}{q.customer_address ? ` · ${q.customer_address}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <StatusPill status={q.status} />
            {urgency && <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold border ${urgency.color}`}>{urgency.emoji} {urgency.label}</span>}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-x-6 mt-3">
          <div>
            <InfoRow label="Territory" value={q.region || 'Unassigned'} />
            <InfoRow label="Project Manager" value={q.project_manager_name || '—'} />
            <InfoRow label="P1 Verified" value={p1Verified ? 'Yes' : 'No'} />
            <InfoRow label="P2 Verified" value={p2Verified ? 'Yes' : 'No'} />
          </div>
          <div>
            <div className="text-xs text-muted-foreground mb-1">Trade Start Dates</div>
            {Object.keys(tradeStarts).length === 0
              ? <p className="text-xs text-muted-foreground italic">No trade dates set</p>
              : <ul className="space-y-1">
                  {Object.entries(tradeStarts).map(([trade, v]) => {
                    const d = typeof v === 'object' ? v?.date : v;
                    return (
                      <li key={trade} className="text-xs flex justify-between">
                        <span>{trade}</span>
                        <span className="font-medium">{d ? format(new Date((d.includes('T') ? d : d + 'T12:00:00')), 'MMM d, yyyy') : '—'}</span>
                      </li>
                    );
                  })}
                </ul>}
            <div className="text-xs text-muted-foreground mt-2 mb-1">Assigned Contractors</div>
            {contractors.length === 0
              ? <p className="text-xs text-muted-foreground italic">No contractors assigned</p>
              : <div className="flex flex-wrap gap-1">{contractors.map(c => <span key={c} className="text-xs px-1.5 py-0.5 rounded bg-muted">{c}</span>)}</div>}
          </div>
        </div>

        <JobScheduleFields quote={q} p1Verified={p1Verified} />
      </Card>

      <div className="grid sm:grid-cols-3 gap-3">
        <Card className="p-3">
          <div className="flex items-center gap-2"><Package className="w-4 h-4 text-blue-500" /><span className="text-xs font-semibold">Materials ETA</span></div>
          {sentRequired > 0 ? (
            <p className="text-xs text-muted-foreground mt-1">
              <span className="font-semibold text-foreground">{sentCount}/{sentRequired} sent</span>
              <span className="mx-1">·</span>
              <span className="font-semibold text-foreground">{deliveredCount}/{sentRequired} delivered</span>
            </p>
          ) : (
            <p className="text-xs text-muted-foreground mt-1">No materials</p>
          )}
          {eta.total > 0 && (
            <p className="text-xs text-muted-foreground mt-0.5">{eta.withEta}/{eta.total} online ETA</p>
          )}
          {eta.earliest && (
            <p className="text-xs font-medium text-foreground mt-0.5">
              {eta.earliest === eta.latest
                ? `ETA ${format(new Date(`${eta.earliest}T12:00:00`), 'MMM d, yyyy')}`
                : `ETA ${format(new Date(`${eta.earliest}T12:00:00`), 'MMM d')} – ${format(new Date(`${eta.latest}T12:00:00`), 'MMM d, yyyy')}`}
            </p>
          )}
          <p className="text-xs text-muted-foreground mt-0.5">{inStockCount > 0 ? `${inStockCount} in stock` : 'None in stock'}</p>
        </Card>
        <Card className="p-3">
          <div className="flex items-center gap-2"><AlertTriangle className={`w-4 h-4 ${conflicts.length > 0 ? 'text-red-500' : 'text-muted-foreground'}`} /><span className="text-xs font-semibold">Conflicts</span></div>
          <p className="text-xs text-muted-foreground mt-1">{conflicts.length > 0 ? `${conflicts.length} conflict${conflicts.length !== 1 ? 's' : ''}` : 'None'}</p>
        </Card>
        <Card className="p-3">
          <div className="flex items-center gap-2"><CheckCircle2 className={`w-4 h-4 ${job.readyForStart ? 'text-emerald-500' : 'text-amber-500'}`} /><span className="text-xs font-semibold">Scheduling Status</span></div>
          <p className="text-xs text-muted-foreground mt-1">{job.schedStatus}{job.daysRemaining !== null ? ` · ${job.daysRemaining < 0 ? `${Math.abs(job.daysRemaining)}d late` : `${job.daysRemaining}d`}` : ''}</p>
        </Card>
      </div>

      {/* What changed after sold — the after-sold notes behind the scope-change flag. */}
      <ScopeChangePanel quote={q} />

      {/* AFS changes live on the job — shown here, and rolled into its financials. */}
      <AfsChangesCard
        parentQuote={q}
        changes={(job.afsJobs || []).map(a => a.quote)}
        onOpenScope={(afsQuote) => onOpenScope({ quote: afsQuote })}
      />

      {conflicts.length > 0 && (
        <Card className="p-3 border-red-200 bg-red-50/30">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-red-700 mb-1.5"><AlertTriangle className="w-3.5 h-3.5" /> Scheduling Conflicts</div>
          <ul className="space-y-1.5">
            {conflicts.map(c => <li key={c.key} className="text-xs"><span className="font-medium text-foreground">{c.label}:</span> <span className="text-muted-foreground">{c.detail}</span></li>)}
          </ul>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => onOpenScope(job)} className="gap-1.5"><Wrench className="w-3.5 h-3.5" /> Scope</Button>
        <Button size="sm" variant="outline" onClick={() => onSchedule(job)} className="gap-1.5"><CalendarClock className="w-3.5 h-3.5" /> Schedule</Button>
        <Button size="sm" variant="outline" onClick={() => onOpenFullDrawer(job)} className="gap-1.5"><HardHat className="w-3.5 h-3.5" /> Full Details</Button>
        <Button size="sm" variant="outline" onClick={() => onSendScopes(job)} className="gap-1.5"><Send className="w-3.5 h-3.5" /> Send Scopes</Button>
        {onSendGeneralLabour && (
          <Button size="sm" variant="outline" onClick={() => onSendGeneralLabour(q)} className="gap-1.5"><Hammer className="w-3.5 h-3.5" /> General Labour</Button>
        )}
        {pinnedJob && pinnedJob.id !== q.id ? (
          <Button
            size="sm"
            variant="outline"
            onClick={onClearPin}
            className="gap-1.5 border-primary/30 text-primary"
            title={`Comparing with ${pinnedJob.quote_number}. Click to unpin.`}
          >
            <PinOff className="w-3.5 h-3.5" /> Unpin compare
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            onClick={onPinCurrent}
            className="gap-1.5"
            title="Pin this job to compare against another"
          >
            <Pin className="w-3.5 h-3.5" /> Pin to compare
          </Button>
        )}
        <SchedulingEmailActions quote={q} allQuotes={allQuotes} onScheduleOpen={onScheduleOpen} variant="stepper" readOnly />
        {onArchive && (
          <Button size="sm" variant="outline" onClick={() => onArchive(q)} className="gap-1.5 text-amber-700 border-amber-300 hover:bg-amber-50">
            <Archive className="w-3.5 h-3.5" /> Archive
          </Button>
        )}
      </div>
    </div>
  );
}

function SchedulingJobWorkspace({
  job, view, setView, filteredQuotes, reportMap, payment1ByQuote, payment2ByQuote, poOrderedByQuote, contractSignedByQuote,
  materialEtaByQuote, paymentUrgencyByQuote, payment1VerifiedByQuote, quoteReports, materialLineItems, materialOrders,
  onOpenScope, onSendScopes, onSchedule, onOpenFullDrawer, onSendGeneralLabour,
  onScopeOpenDefault, onScheduleOpenDefault, onFilterNeedsAction, schedulerLabelByQuoteId,
  onArchiveJob,
}) {
  const onScheduleOpen = onScheduleOpenDefault;

  const [archiveDialog, setArchiveDialog] = useState(null);
  const [pinnedJobId, setPinnedJobId] = useState(() => { try { return sessionStorage.getItem(PIN_KEY) || null; } catch { return null; } });
  const pinnedJob = useMemo(() => filteredQuotes.find(q => q.id === pinnedJobId) || null, [filteredQuotes, pinnedJobId]);
  const pinCurrent = () => { try { sessionStorage.setItem(PIN_KEY, job?.quote?.id || ''); } catch {} setPinnedJobId(job?.quote?.id || null); };
  const clearPin = () => { try { sessionStorage.removeItem(PIN_KEY); } catch {} setPinnedJobId(null); };
  const showCompare = !!job && !!pinnedJob && pinnedJob.id !== job.quote.id;
  return (
    <div className="space-y-3">
      <div className="flex gap-1 border-b overflow-x-auto">
        {VIEWS.map(v => (
          <button
            key={v.id}
            onClick={() => setView(v.id)}
            className={`px-3.5 py-2 text-sm font-medium border-b-2 transition-all -mb-px whitespace-nowrap ${view === v.id ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground hover:border-muted-foreground/40'}`}
          >
            {v.label}
          </button>
        ))}
      </div>

      {view === 'detail' && (
        <>
          <DailyActivityOverview
            quotes={filteredQuotes}
            quoteReports={quoteReports}
            materialLineItems={materialLineItems}
            payment1VerifiedByQuote={payment1VerifiedByQuote}
            materialEtaByQuote={materialEtaByQuote}
            schedulerLabelByQuoteId={schedulerLabelByQuoteId}
            onScopeOpen={onScopeOpenDefault}
            onScheduleOpen={onScheduleOpenDefault}
            onFilterNeedsAction={onFilterNeedsAction}
          />
          {job && (
            <>
            {showCompare && (
              <SideBySideCompare primary={job.quote} secondary={pinnedJob} onClear={clearPin} />
            )}
            <JobDetail
              job={job}
              allQuotes={filteredQuotes}
              materialEtaByQuote={materialEtaByQuote}
              paymentUrgency={paymentUrgencyByQuote}
              p1Verified={payment1VerifiedByQuote[job.quote.id] === true}
              p2Verified={!!(reportMap || {})[job.quote.id]?.payment_2_verified}
              onOpenScope={onOpenScope}
              onSendScopes={onSendScopes}
              onSchedule={onSchedule}
              onOpenFullDrawer={onOpenFullDrawer}
              onScheduleOpen={onScheduleOpen}
              onSendGeneralLabour={onSendGeneralLabour}
              pinnedJob={pinnedJob}
              onPinCurrent={pinCurrent}
              onClearPin={clearPin}
              onArchive={onArchiveJob ? (q) => setArchiveDialog(q) : undefined}
              />
              </>
              )}
              </>
              )}

              {archiveDialog && (
              <ArchiveJobDialog
              open={!!archiveDialog}
              onOpenChange={(o) => { if (!o) setArchiveDialog(null); }}
              quote={archiveDialog}
              mode="archive"
              onDone={onArchiveJob}
              />
              )}
              </div>
              );
}

export default React.memo(SchedulingJobWorkspace);