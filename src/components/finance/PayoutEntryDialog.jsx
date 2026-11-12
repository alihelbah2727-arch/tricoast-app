import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2 } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';

const CHARGE_TYPES = {
  extras: {
    label: 'Extras',
    amountLabel: 'Extras to Charge',
    noteLabel: 'What the extras are for',
    notePlaceholder: 'e.g. extra tile work, dump fees',
  },
  material: {
    label: 'Material',
    amountLabel: 'Material Charges',
    noteLabel: 'What the material charges cover',
    notePlaceholder: 'e.g. tile, adhesive, trim',
  },
};

const today = () => new Date().toISOString().slice(0, 10);
const num = (value) => {
  const n = Number(String(value ?? '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/**
 * Records (or corrects) one payout to a subcontractor against a job and trade,
 * with an optional charge attached to the payment, flagged as Extras or Material.
 */
export default function PayoutEntryDialog({ open, onOpenChange, payout, subcontractor, job }) {
  const queryClient = useQueryClient();
  const [payoutAmount, setPayoutAmount] = useState('');
  const [chargeType, setChargeType] = useState('extras');
  const [extrasAmount, setExtrasAmount] = useState('');
  const [extrasNote, setExtrasNote] = useState('');
  const [payoutDate, setPayoutDate] = useState(today());
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPayoutAmount(payout ? String(payout.payout_amount ?? '') : '');
    setChargeType(payout?.charge_type === 'material' ? 'material' : 'extras');
    setExtrasAmount(payout && payout.extras_amount ? String(payout.extras_amount) : '');
    setExtrasNote(payout?.extras_note || '');
    setPayoutDate(payout?.payout_date || today());
    setNote(payout?.note || '');
    setSaving(false);
  }, [open, payout]);

  const pay = num(payoutAmount);
  const extras = num(extrasAmount);
  const net = pay + extras;
  const invalid = !payoutDate || (pay <= 0 && extras <= 0);

  async function handleSave() {
    if (invalid || saving) return;
    setSaving(true);
    try {
      const payload = {
        subcontractor_id: subcontractor?.id,
        subcontractor_name: subcontractor?.name || '',
        trade: job?.trade || '',
        quote_id: job?.quoteId,
        quote_number: job?.quoteNumber || '',
        customer_name: job?.customerName || '',
        payout_amount: pay,
        charge_type: chargeType,
        extras_amount: extras,
        extras_note: extrasNote.trim(),
        payout_date: payoutDate,
        note: note.trim(),
      };
      if (payout?.id) {
        await base44.entities.SubcontractorPayout.update(payout.id, payload);
      } else {
        const me = await base44.auth.me().catch(() => null);
        await base44.entities.SubcontractorPayout.create({
          ...payload,
          created_by_email: me?.email || '',
          created_by_name: me?.full_name || '',
        });
      }
      queryClient.invalidateQueries({ queryKey: ['subcontractor-payables'] });
      queryClient.invalidateQueries({ queryKey: ['finance-payouts'] });
      toast.success(payout?.id ? 'Payout updated' : 'Payout recorded');
      onOpenChange(false);
    } catch (error) {
      toast.error(error?.message || 'Could not save the payout');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!saving) onOpenChange(v); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{payout?.id ? 'Correct Payout' : 'Record Payout'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-1 text-xs text-muted-foreground">
          <p className="text-sm font-medium text-foreground">{subcontractor?.name || 'Subcontractor'}</p>
          <p>
            {job?.quoteNumber || '—'} · {job?.trade || '—'} · {job?.customerName || '—'}
          </p>
          {job?.balance !== undefined && (
            <p>Balance due on this trade: <span className="font-semibold text-foreground">{formatCurrency(job.balance)}</span></p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="payout-amount" className="text-xs">Payout Amount</Label>
            <Input
              id="payout-amount"
              inputMode="decimal"
              value={payoutAmount}
              onChange={(e) => setPayoutAmount(e.target.value)}
              placeholder="0.00"
              className="h-9"
            />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="payout-extras" className="text-xs">{CHARGE_TYPES[chargeType].amountLabel}</Label>
              <div className="inline-flex rounded-md border overflow-hidden">
                {Object.entries(CHARGE_TYPES).map(([key, cfg]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setChargeType(key)}
                    className={`px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      chargeType === key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    {cfg.label}
                  </button>
                ))}
              </div>
            </div>
            <Input
              id="payout-extras"
              inputMode="decimal"
              value={extrasAmount}
              onChange={(e) => setExtrasAmount(e.target.value)}
              placeholder="0.00"
              className="h-9"
            />
          </div>
        </div>

        {extras > 0 && (
          <div className="space-y-1">
            <Label htmlFor="payout-extras-note" className="text-xs">{CHARGE_TYPES[chargeType].noteLabel}</Label>
            <Input
              id="payout-extras-note"
              value={extrasNote}
              onChange={(e) => setExtrasNote(e.target.value)}
              placeholder={CHARGE_TYPES[chargeType].notePlaceholder}
              className="h-9"
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="payout-date" className="text-xs">Payout Date</Label>
            <Input
              id="payout-date"
              type="date"
              value={payoutDate}
              onChange={(e) => setPayoutDate(e.target.value)}
              className="h-9"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="payout-note" className="text-xs">Reference / Note</Label>
            <Input
              id="payout-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e-transfer, cheque #"
              className="h-9"
            />
          </div>
        </div>

        <div className="rounded-lg border bg-muted/30 px-3 py-2 flex items-center justify-between text-xs">
          <span className="text-muted-foreground">Total released</span>
          <span className="text-sm font-semibold text-foreground">{formatCurrency(net)}</span>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button size="sm" onClick={handleSave} disabled={invalid || saving}>
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />}
            {payout?.id ? 'Save Correction' : 'Record Payout'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}