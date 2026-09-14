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
import { Combobox } from '@/components/ui/combobox';
import { Loader2, PackagePlus, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

const QTY_UNITS = ['Each', 'FT', 'SQFT'];

const emptyRow = () => ({ material_name: '', quantity: '1', qty_unit: 'Each' });

export default function MaterialRequestDialog({ open, onClose, quote, jobs, onSubmitted }) {
  const [selectedQuoteId, setSelectedQuoteId] = useState(quote?.id || '');
  const [rows, setRows] = useState([emptyRow()]);
  const [neededBy, setNeededBy] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setSelectedQuoteId(quote?.id || '');
  }, [quote?.id, open]);

  const activeQuote = quote || jobs?.find((j) => j.id === selectedQuoteId);

  const reset = () => {
    setRows([emptyRow()]);
    setNeededBy('');
    setNotes('');
  };

  const updateRow = (i, field, value) => {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, [field]: value } : r)));
  };

  const addRow = () => setRows((prev) => [...prev, emptyRow()]);
  const removeRow = (i) => setRows((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== i) : prev));

  const handleSubmit = async () => {
    if (!activeQuote) {
      toast.error('Select a job to request material for.');
      return;
    }
    const clean = rows
      .map((r) => ({ ...r, material_name: r.material_name.trim(), quantity: Number(r.quantity) || 1 }))
      .filter((r) => r.material_name);
    if (clean.length === 0) {
      toast.error('Enter at least one material name.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await base44.functions.invoke('submitMaterialRequest', {
        quote_id: activeQuote.id,
        materials: clean.map((r) => ({ material_name: r.material_name, quantity: r.quantity, qty_unit: r.qty_unit })),
        needed_by_date: neededBy || null,
        notes: notes.trim(),
      });
      toast.success(clean.length === 1 ? 'Material request sent to purchasing' : `${clean.length} material requests sent to purchasing`);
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
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackagePlus className="w-4 h-4" /> Request Material from Purchasing
          </DialogTitle>
          <DialogDescription>
            Submit one or more material requests for a job. Purchasing is notified and a line item is
            added to the job's material order for each material.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          {!quote && (
            <div className="space-y-1.5">
              <Label>Job</Label>
              <Combobox
                value={selectedQuoteId}
                onValueChange={setSelectedQuoteId}
                placeholder="Select a job..."
                searchPlaceholder="Search by customer or quote number..."
                emptyText="No matching jobs."
                disabled={submitting}
                options={(jobs || []).map((j) => ({
                  value: j.id,
                  label: `${j.customer_name} — ${j.quote_number}`,
                }))}
              />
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

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Materials</Label>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 text-xs gap-1 text-orange-700 hover:bg-orange-50"
                onClick={addRow}
                disabled={submitting}
              >
                <Plus className="w-3.5 h-3.5" /> Add material
              </Button>
            </div>

            {rows.map((row, i) => (
              <div key={i} className="rounded-md border p-2.5 space-y-2 bg-muted/20">
                <div className="flex gap-2 items-start">
                  <Input
                    value={row.material_name}
                    onChange={(e) => updateRow(i, 'material_name', e.target.value)}
                    placeholder="e.g. Cement board, 1/2 inch"
                    disabled={submitting}
                    className="flex-1"
                  />
                  {rows.length > 1 && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-9 w-9 text-destructive hover:bg-destructive/10 shrink-0"
                      onClick={() => removeRow(i)}
                      disabled={submitting}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Quantity</Label>
                    <Input
                      type="number"
                      min="1"
                      value={row.quantity}
                      onChange={(e) => updateRow(i, 'quantity', e.target.value)}
                      disabled={submitting}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Unit</Label>
                    <Select
                      value={row.qty_unit}
                      onValueChange={(v) => updateRow(i, 'qty_unit', v)}
                      disabled={submitting}
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {QTY_UNITS.map((u) => (
                          <SelectItem key={u} value={u}>{u}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            ))}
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
            Submit {rows.length > 1 ? `${rows.length} Requests` : 'Request'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}