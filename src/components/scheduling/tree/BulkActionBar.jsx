import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { startOfWeek } from '@/lib/schedulingCascade';
import { weekBucketToMonday } from './schedulingTree';
import { START_WEEK_TREE } from '@/lib/purchasingChecklist';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import SchedulingExportButton from './SchedulingExportButton';
import { Loader2, Send, UserCog, CalendarRange, Flag, X, CheckSquare } from 'lucide-react';

export default function BulkActionBar({
  selectedCount, selectedJobs, pmOptions, onClear, onSendScopesAll,
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [pmOpen, setPmOpen] = useState(false);
  const [weekOpen, setWeekOpen] = useState(false);
  const [flagOpen, setFlagOpen] = useState(false);
  const [pmEmail, setPmEmail] = useState('');
  const [pmName, setPmName] = useState('');
  const [weekDate, setWeekDate] = useState('');

  if (selectedCount === 0) return null;

  const ids = selectedJobs.map(j => j.quote.id);
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
    queryClient.invalidateQueries({ queryKey: ['scheduling-quote-reports', 'v2-3000'] });
  };

  const bulkUpdate = async (fields) => {
    setBusy(true);
    try {
      await base44.entities.Quote.bulkUpdate(ids.map(id => ({ id, ...fields })));
      toast.success(`Updated ${ids.length} job${ids.length !== 1 ? 's' : ''}`);
      invalidate();
      onClear?.();
    } catch (e) {
      toast.error('Bulk update failed');
    }
    setBusy(false);
  };

  const applyPm = async () => {
    if (!pmEmail) { toast.error('Select a project manager'); return; }
    await bulkUpdate({ project_manager_email: pmEmail, project_manager_name: pmName || pmEmail });
    setPmOpen(false); setPmEmail(''); setPmName('');
  };

  const applyWeek = async () => {
    if (!weekDate) { toast.error('Select a date'); return; }
    const monday = startOfWeek(new Date(weekDate + 'T12:00:00')).toISOString().slice(0, 10);
    await bulkUpdate({ job_start_date: monday });
    setWeekOpen(false); setWeekDate('');
    toast.message(`Start date set to week of ${format(new Date(monday + 'T12:00:00'), 'MMM d, yyyy')}`);
  };

  const applyFlag = async () => {
    const now = new Date().toISOString();
    await bulkUpdate({
      scope_change_for_scheduling: true,
      scope_change_for_scheduling_at: now,
      scope_change_for_scheduling_by: user?.email || '',
      scope_change_for_scheduling_note: 'Bulk flagged for review from Scheduling Hub',
    });
    setFlagOpen(false);
  };

  return (
    <>
      <div className="sticky bottom-0 z-30 mt-2 flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 shadow-lg backdrop-blur flex-wrap">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary">
          <CheckSquare className="w-4 h-4" /> {selectedCount} selected
        </span>
        <div className="h-5 w-px bg-border" />
        <Button size="sm" variant="outline" onClick={() => setPmOpen(true)} disabled={busy} className="gap-1.5 bg-card">
          <UserCog className="w-3.5 h-3.5" /> Assign PM
        </Button>
        <Button size="sm" variant="outline" onClick={() => setWeekOpen(true)} disabled={busy} className="gap-1.5 bg-card">
          <CalendarRange className="w-3.5 h-3.5" /> Set delivery week
        </Button>
        <Button size="sm" variant="outline" onClick={() => setFlagOpen(true)} disabled={busy} className="gap-1.5 bg-card">
          <Flag className="w-3.5 h-3.5" /> Flag for review
        </Button>
        <Button size="sm" variant="default" onClick={onSendScopesAll} disabled={busy} className="gap-1.5">
          <Send className="w-3.5 h-3.5" /> Send Scopes to all
        </Button>
        <SchedulingExportButton jobs={selectedJobs} label={`Export selected (${selectedCount})`} />
        <button onClick={onClear} className="ml-auto p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground" title="Clear selection">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Assign PM */}
      <Dialog open={pmOpen} onOpenChange={(o) => { setPmOpen(o); if (!o) { setPmEmail(''); setPmName(''); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Assign PM to {selectedCount} job{selectedCount !== 1 ? 's' : ''}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>Project Manager</Label>
              <select
                value={pmEmail}
                onChange={(e) => {
                  const v = e.target.value;
                  setPmEmail(v);
                  const opt = pmOptions.find(o => o.value === v);
                  setPmName(opt?.label || '');
                }}
                className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm"
              >
                <option value="">Select a project manager…</option>
                {pmOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Display name (optional override)</Label>
              <input value={pmName} onChange={(e) => setPmName(e.target.value)} className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPmOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={applyPm} disabled={busy}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Assign'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Set delivery week */}
      <Dialog open={weekOpen} onOpenChange={(o) => { setWeekOpen(o); if (!o) setWeekDate(''); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Set delivery week for {selectedCount} job{selectedCount !== 1 ? 's' : ''}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-xs text-muted-foreground">
              Pick any date in the target week — each job's start date will be set to that week's Monday.
            </p>
            <div className="space-y-1.5">
              <Label>Target week (any date)</Label>
              <input type="date" value={weekDate} min={format(new Date(), 'yyyy-MM-dd')} onChange={(e) => setWeekDate(e.target.value)} className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm" />
            </div>
            {weekDate && (
              <p className="text-xs text-emerald-700 font-medium">
                → Start date: {format(new Date(startOfWeek(new Date(weekDate + 'T12:00:00')).toISOString().slice(0,10) + 'T12:00:00'), 'EEE, MMM d, yyyy')}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWeekOpen(false)} disabled={busy}>Cancel</Button>
            <Button onClick={applyWeek} disabled={busy}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Apply'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Flag for review */}
      <Dialog open={flagOpen} onOpenChange={setFlagOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Flag {selectedCount} job{selectedCount !== 1 ? 's' : ''} for review?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2">
            Each job will be marked with a scheduling scope-change flag so it surfaces in the Conflicts filter for follow-up.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFlagOpen(false)} disabled={busy}>Cancel</Button>
            <Button variant="destructive" onClick={applyFlag} disabled={busy}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Flag for review'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export { START_WEEK_TREE, weekBucketToMonday };