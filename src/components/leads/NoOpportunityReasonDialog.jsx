import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2 } from 'lucide-react';

const NO_OPPORTUNITY_REASONS = [
  'Duplicate lead',
  'Outside of service area',
  'Customer information missing',
  'Customer unreachable',
  'Service not offered',
  'Wrong program',
  'Test lead',
  'Other',
];

/**
 * Forces a closing reason before a lead is moved into the "No Opportunity" status.
 * Required by business rule: a reason must be captured whenever a lead is marked
 * No Opportunity, so the team retains a loss reason for every disqualified lead.
 *
 * Props:
 *  - open: boolean
 *  - lead: the lead being changed (used to prefill existing reason)
 *  - onConfirm: async ({ closing_reason_category, closing_reason_notes }) => void
 *  - onClose: () => void
 */
export default function NoOpportunityReasonDialog({ open, lead, onConfirm, onClose }) {
  const [category, setCategory] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && lead) {
      setCategory(lead.closing_reason_category || '');
      setNotes(lead.closing_reason_notes || '');
    }
  }, [open, lead]);

  const handleConfirm = async () => {
    if (!category) return;
    setSaving(true);
    try {
      await onConfirm({ closing_reason_category: category, closing_reason_notes: notes });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !saving) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base">Reason required — No Opportunity</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <p className="text-xs text-muted-foreground">
            A closing reason is required before this lead can be marked as <strong>No Opportunity</strong>.
          </p>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Reason *</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="w-full bg-white"><SelectValue placeholder="Select a reason..." /></SelectTrigger>
              <SelectContent>
                {NO_OPPORTUNITY_REASONS.map(r => (
                  <SelectItem key={r} value={r}>{r}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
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
          <Button onClick={handleConfirm} disabled={!category || saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            Confirm & Update
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}