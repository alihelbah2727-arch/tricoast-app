import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { toWorkday, addWorkdays, formatDate, TRADES } from '@/lib/scheduleUtils';
import { toast } from 'sonner';
import { getCriticalGates } from '@/lib/schedulingGates';

// Lets scheduling/admin/PM create a new ScheduleTask directly from the Gantt
// for a selected job. Snaps the start to the next workday and derives the end
// from the workday duration (milestones are point-in-time with no duration).
export default function GanttAddTaskDialog({ quote, nextSequence, onClose }) {
  const queryClient = useQueryClient();
  const { data: subcontractors = [] } = useQuery({
    queryKey: ['gantt-subcontractor-options'],
    queryFn: () => base44.entities.Subcontractor.list('-updated_date', 500),
    staleTime: 5 * 60 * 1000,
  });
  const { data: gateReport = null } = useQuery({
    queryKey: ['gantt-gate-report', quote?.id],
    queryFn: async () => base44.entities.QuoteReport.filter({ quote_id: quote.id }),
    enabled: !!quote?.id,
    staleTime: 60000,
  });
  // Check ALL reports for this quote — the verified flag may live on a
  // non-first report, so reading only reports[0] could leave the gate locked
  // even after P1 was verified.
  const gate = getCriticalGates({ quote, p1Verified: (gateReport || []).some(r => r.payment_1_verified) });
  const contractorOptions = useMemo(() => {
    const set = new Set();
    subcontractors.forEach(s => { if (s.name) set.add(s.name); });
    Object.values(quote?.trade_contractors || {}).forEach(n => { if (n) set.add(n); });
    return Array.from(set).sort();
  }, [subcontractors, quote?.trade_contractors]);

  const defaultStart = useMemo(() => {
    const base = quote?.job_start_date ? new Date(quote.job_start_date + 'T00:00:00') : new Date();
    return formatDate(toWorkday(base));
  }, [quote?.job_start_date]);

  const [name, setName] = useState('');
  const [trade, setTrade] = useState('General');
  const [startDate, setStartDate] = useState(defaultStart);
  const [duration, setDuration] = useState(1);
  const [contractor, setContractor] = useState('');
  const [isMilestone, setIsMilestone] = useState(false);
  const [saving, setSaving] = useState(false);

  // Reset the form each time a new job opens the dialog.
  useEffect(() => {
    setName('');
    setTrade('General');
    setStartDate(defaultStart);
    setDuration(1);
    setContractor('');
    setIsMilestone(false);
  }, [defaultStart]);

  const handleCreate = async () => {
    if (!name.trim()) { toast.error('Task name is required'); return; }
    if (!startDate) { toast.error('Start date is required'); return; }
    if (!quote?.id) { toast.error('No job selected'); return; }
    setSaving(true);
    try {
      const start = toWorkday(new Date(startDate + 'T00:00:00'));
      const dur = Math.max(1, Number(duration) || 1);
      const end = isMilestone ? start : addWorkdays(start, dur - 1);
      const taskId = 'm' + Date.now().toString(36);
      await base44.entities.ScheduleTask.create({
        quote_id: quote.id,
        task_id: taskId,
        name: name.trim(),
        trade,
        sequence: nextSequence ?? 0,
        duration_days: isMilestone ? 1 : dur,
        start_date: formatDate(start),
        end_date: formatDate(end),
        assigned_contractor_name: contractor || '',
        is_milestone: isMilestone,
      });
      queryClient.invalidateQueries({ queryKey: ['gantt-schedule-tasks'] });
      toast.success('Task added to schedule');
      onClose?.();
    } catch (e) {
      console.error('create task failed', e);
      toast.error('Failed to create task');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose?.(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add task — {quote?.customer_name || quote?.quote_number || ''}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="gat-name">Task name</Label>
            <Input id="gat-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Demo & rough-in" autoFocus />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Trade</Label>
              <Select value={trade} onValueChange={setTrade}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TRADES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="gat-start">Start date</Label>
              <Input id="gat-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="gat-dur">Duration (workdays)</Label>
              <Input id="gat-dur" type="number" min={1} value={duration} disabled={isMilestone} onChange={(e) => setDuration(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Contractor</Label>
              <Select value={contractor || '__none__'} onValueChange={(v) => setContractor(v === '__none__' ? '' : v)}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Unassigned" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Unassigned</SelectItem>
                  {contractorOptions.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={isMilestone} onCheckedChange={(v) => setIsMilestone(!!v)} />
            Milestone (point-in-time, no duration)
          </label>
          {!gate.gatesMet && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">{gate.reason}</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={handleCreate} disabled={saving || !gate.gatesMet} title={!gate.gatesMet ? gate.reason : undefined}>
            {saving ? 'Adding…' : 'Add task'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}