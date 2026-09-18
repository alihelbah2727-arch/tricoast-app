import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Combobox } from '@/components/ui/combobox';
import { formatCurrency } from '@/lib/quoteUtils';
import { Plus, Trash2, Loader2 } from 'lucide-react';

const REASON_CODES = [
  'Clawback - Cancelled Job',
  'Clawback - Refund Issued',
  'Overpayment Recovery',
  'Advance/Draw Repayment',
  'Admin Fee',
  'Error Correction',
  'Other',
];

// Finance-facing management panel for commission deductions/chargebacks.
// Deductions are created against a sold quote and reduce net commission in reporting.
export default function CommissionDeductionsPanel() {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [quoteId, setQuoteId] = useState('');
  const [amount, setAmount] = useState('');
  const [reasonCode, setReasonCode] = useState('Clawback - Cancelled Job');
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const { data: deductions = [], isLoading } = useQuery({
    queryKey: ['commissionDeductions'],
    queryFn: () => base44.entities.CommissionDeduction.list('-deduction_date', 500),
  });

  const { data: soldQuotes = [] } = useQuery({
    queryKey: ['deductions-sold-quotes'],
    queryFn: async () => {
      const [sold, soldPif] = await Promise.all([
        base44.entities.Quote.filter({ status: 'Sold' }, '-updated_date', 300),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-updated_date', 200),
      ]);
      return [...sold, ...soldPif];
    },
  });

  const selectedQuote = useMemo(() => soldQuotes.find(q => q.id === quoteId), [soldQuotes, quoteId]);
  const totalDeductions = deductions.reduce((s, d) => s + (d.amount || 0), 0);

  const resetForm = () => {
    setQuoteId('');
    setAmount('');
    setReasonCode('Clawback - Cancelled Job');
    setNotes('');
    setDate(new Date().toISOString().slice(0, 10));
  };

  const handleAdd = async () => {
    const amt = parseFloat(amount);
    if (!quoteId) { toast({ title: 'Select a quote', variant: 'destructive' }); return; }
    if (!amt || amt <= 0) { toast({ title: 'Enter a valid amount', variant: 'destructive' }); return; }
    setSaving(true);
    try {
      await base44.entities.CommissionDeduction.create({
        quote_id: quoteId,
        quote_number: selectedQuote?.quote_number || '',
        customer_name: selectedQuote?.customer_name || '',
        rep_email: selectedQuote?.sales_rep_email || '',
        rep_name: selectedQuote?.sales_rep_name || '',
        amount: Math.round(amt * 100) / 100,
        reason_code: reasonCode,
        notes,
        deduction_date: date,
        created_by_email: user?.email || '',
      });
      toast({ title: 'Deduction added' });
      resetForm();
      qc.invalidateQueries({ queryKey: ['commissionDeductions'] });
    } catch (e) {
      toast({ title: 'Failed to add deduction', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (d) => {
    setDeletingId(d.id);
    try {
      await base44.entities.CommissionDeduction.delete(d.id);
      toast({ title: 'Deduction removed' });
      qc.invalidateQueries({ queryKey: ['commissionDeductions'] });
    } catch (e) {
      toast({ title: 'Failed to delete', description: e.message, variant: 'destructive' });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Commission Deductions / Chargebacks</h2>
          <p className="text-sm text-muted-foreground">Record deductions against consultant commissions — reflected in commission reporting.</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">Total deductions</p>
          <p className="text-lg font-bold text-red-600">{formatCurrency(totalDeductions)}</p>
        </div>
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1.5 lg:col-span-2">
            <Label>Quote / Customer</Label>
            <Combobox
              value={quoteId}
              onValueChange={setQuoteId}
              placeholder="Select a sold quote…"
              searchPlaceholder="Search quote # or customer…"
              emptyText="No matching quotes."
              className="h-9"
              options={soldQuotes.map(q => ({
                value: q.id,
                label: `${q.quote_number || '—'} · ${q.customer_name} (${q.sales_rep_name || '—'})`,
              }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Amount ($)</Label>
            <Input type="number" min="0" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" />
          </div>
          <div className="space-y-1.5">
            <Label>Date</Label>
            <Input type="date" value={date} onChange={e => setDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Reason Code</Label>
            <Select value={reasonCode} onValueChange={setReasonCode}>
              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                {REASON_CODES.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 lg:col-span-3">
            <Label>Notes</Label>
            <Textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional details…" />
          </div>
          <div className="flex items-end">
            <Button onClick={handleAdd} disabled={saving} className="w-full gap-1.5">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              Add Deduction
            </Button>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          {isLoading ? (
            <div className="p-6 text-center text-sm text-muted-foreground">Loading…</div>
          ) : deductions.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">No deductions recorded yet.</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-muted/40">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Date</th>
                  <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Quote</th>
                  <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Customer</th>
                  <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Consultant</th>
                  <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Reason</th>
                  <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Notes</th>
                  <th className="text-right px-4 py-2.5 font-medium text-muted-foreground">Amount</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {deductions.map(d => (
                  <tr key={d.id} className="hover:bg-muted/20">
                    <td className="px-4 py-2.5 text-muted-foreground">{d.deduction_date || '—'}</td>
                    <td className="px-4 py-2.5 font-mono">{d.quote_number || '—'}</td>
                    <td className="px-4 py-2.5 font-medium">{d.customer_name || '—'}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{d.rep_name || d.rep_email || '—'}</td>
                    <td className="px-4 py-2.5"><span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 text-xs font-medium">{d.reason_code || 'Other'}</span></td>
                    <td className="px-4 py-2.5 text-muted-foreground max-w-xs truncate" title={d.notes}>{d.notes || '—'}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-red-600">-{formatCurrency(d.amount || 0)}</td>
                    <td className="px-4 py-2.5 text-right">
                      <button onClick={() => handleDelete(d)} disabled={deletingId === d.id} className="text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50">
                        {deletingId === d.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 bg-muted/20 font-bold">
                  <td colSpan={6} className="px-4 py-2.5 text-right">Total</td>
                  <td className="px-4 py-2.5 text-right text-red-600">-{formatCurrency(totalDeductions)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </Card>
    </div>
  );
}