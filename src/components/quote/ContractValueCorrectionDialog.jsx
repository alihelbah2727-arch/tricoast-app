import React, { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, PenLine } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

/**
 * Authorized correction of a locked contract value. The only way a frozen value
 * may change — every correction is recorded with the old/new values, the user,
 * the timestamp and the reason.
 */
export default function ContractValueCorrectionDialog({ open, onOpenChange, quote, lock, onCorrected }) {
  const original = lock?.original || {};
  const [subtotal, setSubtotal] = useState('');
  const [taxAmount, setTaxAmount] = useState('');
  const [total, setTotal] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setSubtotal(''); setTaxAmount(''); setTotal(''); setReason('');
  };

  const handleClose = (next) => {
    if (!next) reset();
    onOpenChange(next);
  };

  const handleSubmit = async () => {
    const values = {};
    if (subtotal !== '') values.subtotal = parseFloat(subtotal);
    if (taxAmount !== '') values.tax_amount = parseFloat(taxAmount);
    if (total !== '') values.total = parseFloat(total);
    if (Object.keys(values).length === 0) {
      toast.error('Enter the corrected value');
      return;
    }
    if (Number.isFinite(values.total) && Number.isFinite(values.subtotal) && Number.isFinite(values.tax_amount)
      && Math.abs((values.subtotal + values.tax_amount) - values.total) > 1) {
      toast.error('Subtotal + tax must equal the corrected total');
      return;
    }
    setSaving(true);
    try {
      const res = await base44.functions.invoke('correctContractValue', {
        quote_id: quote.id,
        reason,
        values,
      });
      if (res?.data?.corrected) {
        toast.success('Contract value corrected and logged');
        reset();
        onOpenChange(false);
        onCorrected?.();
      } else {
        toast.error(res?.data?.error || 'Correction failed');
      }
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'Correction failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PenLine className="w-4 h-4" /> Correct locked contract value
          </DialogTitle>
          <DialogDescription>
            Locked at {original.total != null ? `$${Number(original.total).toLocaleString()}` : '—'} when this contract closed.
            The correction keeps the previous value in the history and is written to the job activity log.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Subtotal</Label>
              <Input
                type="number"
                step="0.01"
                placeholder={original.subtotal != null ? String(original.subtotal) : '0.00'}
                value={subtotal}
                onChange={(e) => setSubtotal(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Tax</Label>
              <Input
                type="number"
                step="0.01"
                placeholder={original.tax_amount != null ? String(original.tax_amount) : '0.00'}
                value={taxAmount}
                onChange={(e) => setTaxAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Total</Label>
              <Input
                type="number"
                step="0.01"
                placeholder={original.total != null ? String(original.total) : '0.00'}
                value={total}
                onChange={(e) => setTotal(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Reason (recorded with your name and the time)</Label>
            <Textarea
              rows={3}
              placeholder="e.g. Verified against the signed contract — the condo credit was applied after signing."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <p className="text-[11px] text-muted-foreground">
            Leave a field blank to keep its recorded value. Reason must be at least 10 characters.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => handleClose(false)}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={saving || reason.trim().length < 10} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <PenLine className="w-4 h-4" />}
            Save correction
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}