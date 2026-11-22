import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { UserCog } from 'lucide-react';
import { toast } from 'sonner';

const firstName = (name) => {
  const f = String(name || '').trim().split(/[\s._@-]+/)[0];
  return f ? f.charAt(0).toUpperCase() + f.slice(1) : '';
};

/**
 * Scheduler ownership control in the Scheduling Hub job detail.
 * A job belongs to the scheduler covering its district; this lets a scheduler
 * hand the job to the other scheduler, which is saved as an override so the
 * job moves to that scheduler's tree and briefing.
 */
export default function SchedulerReassignControl({ quote, schedulers = [], currentName, assignment, currentUser, onReassigned }) {
  const [target, setTarget] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);

  const currentEmail = (assignment?.scheduler_email || '').toLowerCase();
  const others = schedulers.filter(s => (s.email || '').toLowerCase() !== currentEmail);
  if (others.length === 0) return null;

  const targetName = schedulers.find(s => s.email === target)?.name || '';
  const display = currentName || 'Unassigned';

  const save = async () => {
    const chosen = schedulers.find(s => s.email === target);
    if (!chosen) return;
    setSaving(true);
    try {
      const payload = {
        quote_id: quote.id,
        quote_number: quote.quote_number || '',
        customer_name: quote.customer_name || '',
        district: quote.district || '',
        scheduler_email: chosen.email,
        scheduler_name: chosen.name,
        assigned_by_email: currentUser?.email || '',
        assigned_by_name: currentUser?.name || '',
        assigned_at: new Date().toISOString(),
      };
      if (assignment?.id) await base44.entities.JobSchedulerAssignment.update(assignment.id, payload);
      else await base44.entities.JobSchedulerAssignment.create(payload);
      toast.success(`${quote.quote_number || 'Job'} reassigned to ${firstName(chosen.name)}`);
      setTarget('');
      setConfirming(false);
      onReassigned?.();
    } catch (e) {
      toast.error(e?.message || 'Could not reassign this job');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-2 pt-2 border-t">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <UserCog className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          <span className="text-xs text-muted-foreground">Scheduler</span>
          <span className="text-xs font-semibold">{display}</span>
          {assignment && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 font-semibold">Reassigned</span>}
        </div>
        <div className="flex items-center gap-1.5">
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger className="h-8 w-[190px] text-xs">
              <SelectValue placeholder="Reassign to…" />
            </SelectTrigger>
            <SelectContent>
              {others.map(s => (
                <SelectItem key={s.email} value={s.email}>{s.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" disabled={!target} onClick={() => setConfirming(true)}>
            Reassign
          </Button>
        </div>
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reassign {quote.quote_number || 'this job'} to {firstName(targetName)}?</AlertDialogTitle>
            <AlertDialogDescription>
              {firstName(targetName)} will own this job in the Scheduling Hub. It moves to their work tree and daily briefing.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={saving} onClick={(e) => { e.preventDefault(); save(); }}>
              {saving ? 'Reassigning…' : 'Reassign job'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}