import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Ban, Trash2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { toast } from 'sonner';

// Create / view / delete a personal AI-calling availability block.
// `block` (optional) opens in inspect mode with a Delete action.
// `defaultDate` pre-fills the start date when creating from a calendar day.
export default function AvailabilityBlockDialog({ open, onOpenChange, block, defaultDate, onSaved }) {
  const { user } = useAuth();
  const editing = !!block;
  const [repEmail, setRepEmail] = useState('');
  const [repName, setRepName] = useState('');
  const [startDate, setStartDate] = useState(defaultDate || '');
  const [startTime, setStartTime] = useState('12:00');
  const [endDate, setEndDate] = useState(defaultDate || '');
  const [endTime, setEndTime] = useState('13:00');
  const [title, setTitle] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (block) {
      const s = String(block.start_at || '').slice(0, 16);
      const e = String(block.end_at || '').slice(0, 16);
      setRepEmail(block.rep_email || '');
      setRepName(block.rep_name || '');
      setStartDate(s ? s.slice(0, 10) : '');
      setStartTime(s ? s.slice(11, 16) : '12:00');
      setEndDate(e ? e.slice(0, 10) : '');
      setEndTime(e ? e.slice(11, 16) : '13:00');
      setTitle(block.title || '');
      setReason(block.reason || '');
    } else {
      setStartDate(defaultDate || '');
      setStartTime('12:00');
      setEndDate(defaultDate || '');
      setEndTime('13:00');
      setTitle('');
      setReason('');
    }
  }, [open, block, defaultDate]);

  useEffect(() => {
    if (open && !block) {
      setRepEmail((user?.email || '').toLowerCase().trim());
      setRepName(user?.full_name || '');
    }
  }, [open, block]);

  const toIso = (date, time) => `${date}T${time || '00:00'}:00`;

  const handleSave = async () => {
    if (!startDate || !startTime || !endDate || !endTime) {
      toast.error('Please set a start and end date/time');
      return;
    }
    const startAt = toIso(startDate, startTime);
    const endAt = toIso(endDate, endTime);
    if (endAt <= startAt) {
      toast.error('End must be after start');
      return;
    }
    setSaving(true);
    try {
      await base44.entities.CallingAvailabilityBlock.create({
        rep_email: repEmail,
        rep_name: repName,
        start_at: startAt,
        end_at: endAt,
        title: title.trim() || null,
        reason: reason.trim() || null,
      });
      toast.success('Time blocked from AI calling');
      onSaved?.();
      onOpenChange(false);
    } catch (e) {
      toast.error('Failed to create block');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!block?.id) return;
    if (!window.confirm('Remove this blocked time? AI calling will be able to schedule into it again.')) return;
    setDeleting(true);
    try {
      await base44.entities.CallingAvailabilityBlock.delete(block.id);
      toast.success('Block removed');
      onSaved?.();
      onOpenChange(false);
    } catch (e) {
      toast.error('Failed to remove block');
    } finally {
      setDeleting(false);
    }
  };

  const fmtRange = (b) => {
    const s = String(b?.start_at || '').slice(0, 16).replace('T', ' ');
    const e = String(b?.end_at || '').slice(0, 16).replace('T', ' ');
    return `${s} → ${e}`;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Ban className="w-4 h-4 text-slate-600" />
            {editing ? 'Blocked time' : 'Block AI calling time'}
          </DialogTitle>
          <p className="text-xs text-muted-foreground -mt-1">
            Personal block — AI calling routing will avoid this window for you only.
          </p>
        </DialogHeader>

        {editing ? (
          <div className="space-y-2 py-1 text-sm">
            {block?.title && <p className="font-medium">{block.title}</p>}
            <p className="text-muted-foreground">{fmtRange(block)}</p>
            {block?.reason && <p className="text-xs text-muted-foreground">{block.reason}</p>}
          </div>
        ) : (
          <div className="space-y-3 py-1">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-[11px] text-muted-foreground mb-1 block">Start date</Label>
                <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="h-9 text-sm" />
              </div>
              <div>
                <Label className="text-[11px] text-muted-foreground mb-1 block">Start time</Label>
                <Input type="time" value={startTime} onChange={e => setStartTime(e.target.value)} className="h-9 text-sm" />
              </div>
              <div>
                <Label className="text-[11px] text-muted-foreground mb-1 block">End date</Label>
                <Input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="h-9 text-sm" min={startDate} />
              </div>
              <div>
                <Label className="text-[11px] text-muted-foreground mb-1 block">End time</Label>
                <Input type="time" value={endTime} onChange={e => setEndTime(e.target.value)} className="h-9 text-sm" />
              </div>
            </div>
            <div>
              <Label className="text-[11px] text-muted-foreground mb-1 block">Label (optional)</Label>
              <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Lunch, Client meeting" className="h-9 text-sm" />
            </div>
            <div>
              <Label className="text-[11px] text-muted-foreground mb-1 block">Reason (optional)</Label>
              <Input value={reason} onChange={e => setReason(e.target.value)} placeholder="Internal note" className="h-9 text-sm" />
            </div>
          </div>
        )}

        <DialogFooter className="gap-2">
          {editing && (
            <Button variant="ghost" size="sm" onClick={handleDelete} disabled={deleting} className="gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/5 sm:mr-auto">
              {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              Remove
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Close</Button>
          {!editing && (
            <Button size="sm" onClick={handleSave} disabled={saving} className="gap-1.5 bg-slate-700 hover:bg-slate-800 text-white border-0">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Ban className="w-3.5 h-3.5" />}
              Block time
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}