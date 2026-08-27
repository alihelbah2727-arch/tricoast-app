import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { GitBranch, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

export default function AddAddonDialog({ open, onOpenChange, parentQuote, onSaved }) {
  const [quoteNumber, setQuoteNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setQuoteNumber('');
      setAmount('');
      setDescription('');
    }
  }, [open]);

  const handleSave = async () => {
    if (!quoteNumber.trim()) { toast.error('Add-on quote number is required'); return; }
    const parsedAmount = parseFloat(amount);
    if (!parsedAmount || parsedAmount <= 0) { toast.error('Enter a valid amount'); return; }
    setSaving(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      await base44.entities.Quote.create({
        parent_quote_id: parentQuote.id,
        quote_number: quoteNumber.trim(),
        customer_name: parentQuote.customerName,
        customer_email: parentQuote.customerEmail || '',
        customer_phone: parentQuote.customerPhone || '',
        sales_rep_name: parentQuote.salesRepName !== '—' ? parentQuote.salesRepName : '',
        sales_rep_email: parentQuote.salesRepEmail || '',
        renovation_type: description.trim() || 'Add-on',
        total: parsedAmount,
        subtotal: parsedAmount,
        status: 'Sold',
        sold_date: today,
        quote_date: today,
        is_active: true,
      });
      toast.success('Add-on contract added');
      onSaved?.();
      onOpenChange(false);
    } catch (e) {
      toast.error('Failed to add add-on: ' + (e?.message || 'Unknown error'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !saving) onOpenChange(false); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base text-purple-700">
            <GitBranch className="w-4 h-4" />
            Add Add-on Contract — {parentQuote?.customerName}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-1">
          <p className="text-sm text-muted-foreground">
            Manually link an add-on contract to parent quote{' '}
            <span className="font-mono font-medium text-foreground">{parentQuote?.quoteNumber}</span>.
            This creates a sold add-on record so it shows in the payment summary.
          </p>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Add-on Quote Number <span className="text-red-500">*</span></Label>
            <Input
              value={quoteNumber}
              onChange={e => setQuoteNumber(e.target.value)}
              placeholder="e.g. HD-ADDON-001"
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Add-on Amount <span className="text-red-500">*</span></Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              placeholder="e.g. 1500.00"
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Description (optional)</Label>
            <Input
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="e.g. Extra tile work, shower upgrade..."
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" disabled={saving} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button size="sm" disabled={saving} onClick={handleSave}>
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : <GitBranch className="w-3.5 h-3.5 mr-1.5" />}
            {saving ? 'Saving...' : 'Add Add-on'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}