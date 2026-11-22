import React, { useState } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertTriangle, BadgeCheck, Wrench, HardHat, CalendarClock, Eraser, Loader2, CheckCircle2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { getConflictReasons } from '@/lib/schedulingCascade';
import { format } from 'date-fns';
import { toast } from 'sonner';

// One-click fixes per conflict reason, plus generic scheduling fixes.
const REASON_FIX = {
  acceptance_unverified: {
    label: 'Mark Verified',
    icon: BadgeCheck,
    kind: 'verify_acceptance',
  },
  scope_change: {
    label: 'Review Scope',
    icon: Wrench,
    kind: 'open_scope',
  },
};

function addWeeks(dateStr, weeks) {
  const d = new Date(dateStr.includes('T') ? dateStr : dateStr + 'T12:00:00');
  d.setDate(d.getDate() + weeks * 7);
  return format(d, 'yyyy-MM-dd');
}

function ConflictCard({ job, onFix, onOpenScope, onOpenFullDrawer, onRefresh }) {
  const q = job.quote;
  const reasons = getConflictReasons(q);
  const [busy, setBusy] = useState(null);
  const [weekDelta, setWeekDelta] = useState('');

  const run = async (kind, payload) => {
    setBusy(kind);
    try {
      if (kind === 'verify_acceptance') {
        await base44.entities.Quote.update(q.id, { contractor_acceptance_verified: true });
        toast.success(`${q.quote_number}: acceptance verified`);
      } else if (kind === 'open_scope') {
        onOpenScope(job);
      } else if (kind === 'swap_contractor') {
        onOpenFullDrawer(job);
      } else if (kind === 'move_week') {
        if (!q.job_start_date) { toast.error('No start date to move'); return; }
        const newDate = addWeeks(q.job_start_date, payload);
        await base44.entities.Quote.update(q.id, { job_start_date: newDate });
        toast.success(`${q.quote_number} moved to ${format(new Date(newDate + 'T12:00:00'), 'MMM d')}`);
        setWeekDelta('');
      } else if (kind === 'push_trades') {
        await base44.entities.Quote.update(q.id, { trade_start_dates: {} });
        toast.success(`${q.quote_number}: trade dates cleared`);
      }
      if (kind !== 'open_scope' && kind !== 'swap_contractor') onRefresh();
    } catch (e) {
      toast.error('Could not apply fix');
      console.error(e);
    } finally {
      setBusy(null);
    }
  };

  const hasStartDate = !!q.job_start_date;
  const hasTradeDates = q.trade_start_dates && Object.keys(q.trade_start_dates).length > 0;

  return (
    <div className="rounded-lg border border-red-200 bg-red-50/30 p-3 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-xs font-bold text-primary">{q.quote_number}</span>
            <span className="text-sm font-semibold truncate">{q.customer_name}</span>
            {q.parent_quote_id && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-semibold">Add-On</span>}
          </div>
          <p className="text-xs text-muted-foreground">{q.renovation_type || '—'}{q.customer_address ? ` · ${q.customer_address}` : ''}</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {q.region || 'Unassigned'} · Start: {q.job_start_date ? format(new Date(q.job_start_date + 'T12:00:00'), 'MMM d, yyyy') : 'No date'}
          </p>
        </div>
      </div>

      {/* Reasons */}
      <div className="space-y-1.5">
        {reasons.map(r => {
          const fix = REASON_FIX[r.key];
          return (
            <div key={r.key} className="rounded-md bg-white/70 border border-red-200/60 p-2">
              <div className="flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-red-500 mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-foreground">{r.label}</p>
                  <p className="text-[11px] text-muted-foreground leading-snug">{r.detail}</p>
                </div>
                {fix && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs gap-1 shrink-0 border-red-300 text-red-700 hover:bg-red-50"
                    disabled={busy !== null}
                    onClick={() => run(fix.kind)}
                  >
                    {busy === fix.kind ? <Loader2 className="w-3 h-3 animate-spin" /> : React.createElement(fix.icon, { className: 'w-3 h-3' })}
                    {fix.label}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Generic fixes: move week, swap contractor, push trades */}
      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-red-200/60">
        <span className="text-[11px] text-muted-foreground font-medium">Quick fixes:</span>
        <div className="flex items-center gap-1">
          <Select value={weekDelta} onValueChange={(v) => { setWeekDelta(v); run('move_week', parseInt(v, 10)); }} disabled={busy !== null || !hasStartDate}>
            <SelectTrigger className="h-7 w-[130px] text-xs">
              <CalendarClock className="w-3 h-3 mr-1" />
              <SelectValue placeholder={hasStartDate ? 'Move week' : 'No start date'} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1">+1 week</SelectItem>
              <SelectItem value="2">+2 weeks</SelectItem>
              <SelectItem value="3">+3 weeks</SelectItem>
              <SelectItem value="-1">−1 week</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs gap-1"
          disabled={busy !== null}
          onClick={() => run('swap_contractor')}
        >
          <HardHat className="w-3 h-3" /> Swap contractor
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs gap-1"
          disabled={busy !== null || !hasTradeDates}
          onClick={() => run('push_trades')}
          title={hasTradeDates ? 'Clear all trade start dates to rebook' : 'No trade dates set'}
        >
          {busy === 'push_trades' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Eraser className="w-3 h-3" />}
          Push trades
        </Button>
      </div>
    </div>
  );
}

export default function ConflictResolutionPanel({ open, onOpenChange, jobs, onOpenScope, onOpenFullDrawer, onRefresh }) {
  const conflictJobs = (jobs || []).filter(j => j.exceptions > 0);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg flex flex-col p-0">
        <SheetHeader className="px-4 pt-4 pb-3 border-b text-left">
          <SheetTitle className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-red-500/10"><AlertTriangle className="w-4 h-4 text-red-600" /></div>
            Scheduling Conflicts
          </SheetTitle>
          <SheetDescription className="text-xs">
            {conflictJobs.length === 0
              ? 'No conflicts in the active pipeline.'
              : `${conflictJobs.length} job${conflictJobs.length !== 1 ? 's' : ''} need resolution. Apply a one-click fix per conflict.`}
          </SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {conflictJobs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mb-2" />
              <p className="text-sm font-medium">All clear</p>
              <p className="text-xs text-muted-foreground">No scheduling conflicts detected.</p>
            </div>
          ) : (
            conflictJobs.map(job => (
              <ConflictCard
                key={job.quote.id}
                job={job}
                onOpenScope={onOpenScope}
                onOpenFullDrawer={onOpenFullDrawer}
                onRefresh={onRefresh}
              />
            ))
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}