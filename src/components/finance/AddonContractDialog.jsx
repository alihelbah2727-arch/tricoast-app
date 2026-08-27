import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Loader2, Plus, Pencil } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useQueryClient } from '@tanstack/react-query';

export default function AddonContractDialog({ report, quote, triggerStyle = 'icon' }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [verified, setVerified] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && report) {
      setAmount(report.addon_amount ? String(report.addon_amount) : '');
      setDescription(report.addon_description || '');
      setPaymentDate(report.addon_payment_date || '');
      setVerified(!!report.addon_payment_verified);
    }
  }, [open, report]);

  const hasAddon = !!(report?.addon_amount || report?.addon_description || report?.addon_payment_date);

  const handleSave = async () => {
    setSaving(true);
    try {
      await base44.entities.QuoteReport.update(report.id, {
        addon_amount: amount ? parseFloat(amount) : 0,
        addon_description: description.trim(),
        addon_payment_date: paymentDate || null,
        addon_payment_verified: verified,
      });
      qc.invalidateQueries({ queryKey: ['ops-quote-reports'] });
      setOpen(false);
    } catch (err) {
      console.error('Failed to save add-on info:', err);
    } finally {
      setSaving(false);
    }
  };

  const trigger = triggerStyle === 'badge' ? (
    <button
      onClick={() => setOpen(true)}
      className="inline-flex items-center gap-1.5 text-sm hover:text-primary transition-colors"
    >
      {hasAddon ? (
        <>
          <span className="font-semibold text-primary">${(report.addon_amount || 0).toFixed(2)}</span>
          <Pencil className="w-3 h-3 text-muted-foreground" />
        </>
      ) : (
        <span className="text-muted-foreground hover:text-primary inline-flex items-center gap-1">
          <Plus className="w-3.5 h-3.5" /> Add
        </span>
      )}
    </button>
  ) : (
    <button
      onClick={() => setOpen(true)}
      className="text-muted-foreground hover:text-primary transition-colors"
      title={hasAddon ? 'Edit add-on contract' : 'Add add-on contract'}
    >
      {hasAddon ? <Pencil className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
    </button>
  );

  return (
    <>
      {trigger}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add-on Contract Info</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Customer</Label>
              <p className="text-sm font-medium">{quote?.customer_name || '—'}</p>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Quote #</Label>
              <p className="text-sm font-mono text-primary">{quote?.quote_number || '—'}</p>
            </div>
            <div>
              <Label htmlFor="addon-amount" className="text-xs text-muted-foreground mb-1.5 block">Add-on Amount ($)</Label>
              <Input
                id="addon-amount"
                type="number"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                placeholder="0.00"
                className="h-9"
              />
            </div>
            <div>
              <Label htmlFor="addon-desc" className="text-xs text-muted-foreground mb-1.5 block">Description</Label>
              <Textarea
                id="addon-desc"
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="e.g. Extra tile work, shower glass upgrade..."
                className="text-sm"
                rows={2}
              />
            </div>
            <div>
              <Label htmlFor="addon-date" className="text-xs text-muted-foreground mb-1.5 block">Payment Date</Label>
              <Input
                id="addon-date"
                type="date"
                value={paymentDate}
                onChange={e => setPaymentDate(e.target.value)}
                className="h-9"
              />
            </div>
            <div className="flex items-center gap-2 pt-1">
              <Checkbox
                id="addon-verified"
                checked={verified}
                onCheckedChange={setVerified}
              />
              <Label htmlFor="addon-verified" className="text-sm cursor-pointer">Payment verified</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}