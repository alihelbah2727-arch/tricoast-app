import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2 } from 'lucide-react';
import { closingReasonsFor, needsCheckBack, checkBackAnswered } from '@/lib/closingReasons';
import CheckBackField from '@/components/leads/CheckBackField';

/**
 * Forces a closing reason before a lead is moved into a status that requires one
 * (Lost, No Opportunity, On Hold or Pending), so every such lead keeps its reason.
 *
 * Props:
 *  - open: boolean
 *  - lead: the lead being changed (used to prefill an existing reason)
 *  - status: the status being applied ('Lost' | 'No Opportunity')
 *  - onConfirm: async ({ closing_reason_category, closing_reason_notes, [hold_check_back_date, hold_check_back_unsure] }) => void
 *    (the check-back answer only for On Hold / Pending)
 *  - onClose: () => void
 */
export default function ClosingReasonDialog({ open, lead, status, onConfirm, onClose }) {
  const [category, setCategory] = useState('');
  const [notes, setNotes] = useState('');
  const [showError, setShowError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checkBack, setCheckBack] = useState({ hold_check_back_date: '', hold_check_back_unsure: false });
  const askCheckBack = needsCheckBack(status);

  useEffect(() => {
    if (open && lead) {
      // Prefill only a reason that belongs to the new status: an On Hold reason must not
      // carry over as the reason the lead was lost.
      const keep = closingReasonsFor(status).includes(lead.closing_reason_category);
      setCategory(keep ? lead.closing_reason_category : '');
      setNotes(keep ? lead.closing_reason_notes || '' : '');
      setCheckBack(needsCheckBack(lead.status) && needsCheckBack(status)
        ? { hold_check_back_date: lead.hold_check_back_date || '', hold_check_back_unsure: lead.hold_check_back_unsure === true }
        : { hold_check_back_date: '', hold_check_back_unsure: false });
      setShowError(false);
    }
  }, [open, lead, status]);

  const handleConfirm = async () => {
    if (!category || (askCheckBack && !checkBackAnswered(checkBack))) {
      setShowError(true);
      return;
    }
    setSaving(true);
    try {
      await onConfirm({ closing_reason_category: category, closing_reason_notes: notes, ...(askCheckBack ? checkBack : {}) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !saving) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base">Reason required — {status}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <p className="text-xs text-muted-foreground">
            A reason code is required before this lead can be marked as <strong>{status}</strong>.
          </p>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Reason *</Label>
            <Select value={category} onValueChange={(v) => { setCategory(v); setShowError(false); }}>
              <SelectTrigger className={`w-full bg-background text-foreground ${showError && !category ? 'border-destructive' : ''}`}>
                <SelectValue placeholder="Select a reason..." />
              </SelectTrigger>
              <SelectContent>
                {closingReasonsFor(status).map(r => (
                  <SelectItem key={r} value={r}>{r}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {showError && !category && (
              <p className="text-xs text-destructive mt-1">Select a reason to continue.</p>
            )}
          </div>
          {askCheckBack && <CheckBackField value={checkBack} onChange={setCheckBack} error={showError} />}
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Notes (optional)</Label>
            <Textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder={category === 'Other' ? 'Please specify the reason...' : 'Add notes (optional)...'}
              rows={3}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={handleConfirm} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            Confirm & Update
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}