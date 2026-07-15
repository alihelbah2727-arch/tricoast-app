import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { format } from 'date-fns';

const REASON_CODES = [
  'Supplier delay / backorder',
  'Order cancelled and reordered',
  'Incorrect ETA entered originally',
  'Customer schedule change',
  'Weather or shipping disruption',
  'Vendor communication update',
  'Other',
];

export default function ETAChangeDialog({ open, onOpenChange, oldEta, newEta, materialName, onConfirm }) {
  const [reasonCode, setReasonCode] = useState('');
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleConfirm = async () => {
    if (!reasonCode) return;
    setSaving(true);
    await onConfirm({ reason: `${reasonCode}${additionalNotes ? ': ' + additionalNotes : ''}` });
    setSaving(false);
    setReasonCode('');
    setAdditionalNotes('');
    onOpenChange(false);
  };

  const handleCancel = () => {
    setReasonCode('');
    setAdditionalNotes('');
    onOpenChange(false);
  };

  const formatDate = (d) => {
    if (!d) return '—';
    try { return format(new Date(d + 'T12:00:00'), 'MMM d, yyyy'); } catch { return d; }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) handleCancel(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-amber-700">
            <AlertTriangle className="w-4 h-4" />
            ETA Date Change — Reason Required
          </DialogTitle>
        </DialogHeader>

        <div className="py-2 space-y-4">
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5 text-sm text-amber-800 space-y-1">
            <p className="font-medium">{materialName}</p>
            <p className="text-xs">
              <span className="line-through text-amber-600">{formatDate(oldEta)}</span>
              <span className="mx-2">→</span>
              <span className="font-semibold">{formatDate(newEta)}</span>
            </p>
            <p className="text-xs text-amber-700">Scheduling will be notified of this change and the reason provided.</p>
          </div>

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Reason for change *</Label>
            <Select value={reasonCode} onValueChange={setReasonCode}>
              <SelectTrigger>
                <SelectValue placeholder="Select a reason..." />
              </SelectTrigger>
              <SelectContent>
                {REASON_CODES.map(r => (
                  <SelectItem key={r} value={r}>{r}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Additional notes (optional)</Label>
            <Input
              placeholder="Any additional context..."
              value={additionalNotes}
              onChange={e => setAdditionalNotes(e.target.value)}
              className="h-9 text-sm"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={handleCancel}>Cancel ETA Change</Button>
          <Button
            size="sm"
            onClick={handleConfirm}
            disabled={!reasonCode || saving}
            className="gap-2 bg-amber-600 hover:bg-amber-700 text-white border-0"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <AlertTriangle className="w-3.5 h-3.5" />}
            {saving ? 'Saving...' : 'Confirm Change'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}