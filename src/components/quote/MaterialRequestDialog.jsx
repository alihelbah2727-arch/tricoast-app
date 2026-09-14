import React, { useState, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Loader2, PackagePlus } from 'lucide-react';
import { toast } from 'sonner';

const QTY_UNITS = ['Each', 'FT', 'SQFT'];

export default function MaterialRequestDialog({ open, onClose, quote, jobs, onSubmitted }) {
  const [selectedQuoteId, setSelectedQuoteId] = useState(quote?.id || '');
  const [materialName, setMaterialName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [qtyUnit, setQtyUnit] = useState('Each');
  const [neededBy, setNeededBy] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setSelectedQuoteId(quote?.id || '');
  }, [quote?.id, open]);

  const activeQuote = quote || jobs?.find((j) => j.id === selectedQuoteId);

  const reset = () => {
    setMaterialName('');
    setQuantity('1');
    setQtyUnit('Each');
    setNeededBy('');
    setNotes('');
  };

  const handleSubmit = async () => {
    if (!activeQuote) {
      toast.error('Select a job to request material for.');
      return;
    }
    if (!materialName.trim()) {
      toast.error('Enter a material name.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await base44.functions.invoke('submitMaterialRequest', {
        quote_id: activeQuote.id,
        material_name: materialName.trim(),
        quantity: Number(quantity) || 1,
        qty_unit: qtyUnit,
        needed_by_date: neededBy || null,
        notes: notes.trim(),
      });
      toast.success('Material request sent to purchasing');
      reset();
      onSubmitted?.(res.data);
      onClose?.();
    } catch (e) {
      toast.error(e?.response?.data?.error || 'Failed to submit request');
    } finally {
      setSubmitting(false);
    }
  };

  const close = () => {
    if (submitting) return;
    reset();
    onClose?.();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackagePlus className="w-4 h-4" /> Request Material from Purchasing
          </DialogTitle>
          <DialogDescription>
            Submit a material request for a job. Purchasing is notified and a line item is
            added to the job's material order automatically.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {!quote && (
            <div className="space-y-1.5">
              <Label>Job</Label>
              <Select value={selectedQuoteId} onValueChange={setSelectedQuoteId} disabled={submitting}>
                <SelectTrigger><SelectValue placeholder="Select a job..." /></SelectTrigger>
                <SelectContent>
                  {(jobs || []).map((j) => (
                    <SelectItem key={j.id} value={j.id}>
                      {j.customer_name} — {j.quote_number}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {activeQuote && (
            <div className="text-xs bg-muted/40 rounded-md px-3 py-2 border">
              <span className="font-medium">{activeQuote.customer_name}</span>
              <span className="text-muted-foreground"> · {activeQuote.quote_number}</span>
              {activeQuote.renovation_type && (
                <span className="text-muted-foreground"> · {activeQuote.renovation_type}</span>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Material name</Label>
            <Input
              value={materialName}
              onChange={(e) => setMaterialName(e.target.value)}
              placeholder="e.g. Cement board, 1/2 inch"
              disabled={submitting}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Quantity</Label>
              <Input
                type="number"
                min="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                disabled={submitting}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Unit</Label>
              <Select value={qtyUnit} onValueChange={setQtyUnit} disabled={submitting}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {QTY_UNITS.map((u) => (
                    <SelectItem key={u} value={u}>{u}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Needed by</Label>
            <Input
              type="date"
              value={neededBy}
              onChange={(e) => setNeededBy(e.target.value)}
              disabled={submitting}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Notes (optional)</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Any details for purchasing..."
              disabled={submitting}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={submitting}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={submitting || !activeQuote}>
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <PackagePlus className="w-4 h-4" />}
            Submit Request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}