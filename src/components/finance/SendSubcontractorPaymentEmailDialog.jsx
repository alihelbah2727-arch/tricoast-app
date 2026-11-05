import React, { useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { formatCurrency } from '@/lib/quoteUtils';
import { safeFormatDate } from '@/lib/subcontractorPayables';
import { toast } from 'sonner';
import { Mail, Loader2, Send } from 'lucide-react';

/**
 * Composes and sends one payment statement to a subcontractor: what is owed,
 * what has been paid, any extras and the remaining balance per job/trade.
 * Only the selected subcontractor's own jobs are included.
 */
export default function SendSubcontractorPaymentEmailDialog({ open, onOpenChange, payable }) {
  const { user } = useAuth();
  const [to, setTo] = useState(payable?.email || '');
  const [subject, setSubject] = useState(
    `Payment statement — ${payable?.name || 'Subcontractor'}${payable?.trade ? ` (${payable.trade})` : ''}`
  );
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const jobs = useMemo(() => payable?.jobs || [], [payable]);

  const draft = useMemo(() => {
    if (!payable) return '';
    const rows = jobs.map((job) => {
      const balance = job.balance !== undefined ? job.balance : job.amount;
      const paid = Number(job.paid) || 0;
      const extras = Number(job.recordedExtras) || 0;
      return [
        `  ${job.quoteNumber || '—'}  |  ${job.customerName || '—'}  |  ${job.trade || '—'}  |  ${safeFormatDate(job.quoteDate)}`,
        `     Contract value: ${formatCurrency(job.jobTotal)}   Paid: ${formatCurrency(paid)}${extras ? `   Extras: ${formatCurrency(extras)}` : ''}   Balance due: ${formatCurrency(balance)}`,
      ].join('\n');
    }).join('\n\n');

    return [
      `Hi ${payable.name},`,
      '',
      `Here is the current payment status for the work assigned to you${payable.trade ? ` (${payable.trade})` : ''}.`,
      '',
      `Total value:      ${formatCurrency(payable.totalOwed + payable.totalPaid)}`,
      `Paid to date:     ${formatCurrency(payable.totalPaid)}`,
      ...(payable.totalExtras > 0 ? [`Extras charged:   ${formatCurrency(payable.totalExtras)}`] : []),
      `Balance owing:    ${formatCurrency(payable.totalOwed)}`,
      '',
      'Jobs:',
      '',
      rows || '  No jobs on file.',
      '',
      'Please reply to this email if anything above does not match your records.',
      '',
      'Thank you,',
      'Tri Coast Home Services',
    ].join('\n');
  }, [payable, jobs]);

  const message = body || draft;

  const handleSend = async () => {
    if (!to.trim()) { setError('Enter the subcontractor email address.'); return; }
    setSending(true);
    setError('');
    try {
      const res = await base44.functions.invoke('sendEmail', {
        to: to.trim(),
        subject: subject.trim() || 'Payment statement',
        body: message,
        sent_by_email: user?.email,
      });
      if (res.data?.error) throw new Error(res.data.error);
      toast.success(`Payment statement sent to ${to.trim()}`);
      onOpenChange(false);
    } catch (e) {
      setError(e.message || 'Could not send the email.');
      toast.error('Could not send the email.');
    } finally {
      setSending(false);
    }
  };

  if (!payable) return null;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!sending) { setError(''); onOpenChange(v); } }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Mail className="w-4 h-4 text-primary" />
            Email Payment Statement
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="rounded-lg border bg-muted/30 p-3 space-y-1 text-xs">
            <div className="flex justify-between"><span className="text-muted-foreground">Owed</span><span className="font-semibold text-amber-600">{formatCurrency(payable.totalOwed)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Paid</span><span className="font-semibold text-emerald-600">{formatCurrency(payable.totalPaid)}</span></div>
            {payable.totalExtras > 0 && (
              <div className="flex justify-between"><span className="text-muted-foreground">Extras</span><span className="font-semibold text-purple-600">{formatCurrency(payable.totalExtras)}</span></div>
            )}
          </div>

          <div>
            <Label className="text-xs">To</Label>
            <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="subcontractor@email.com" className="h-9 text-sm" />
          </div>
          <div>
            <Label className="text-xs">Subject</Label>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} className="h-9 text-sm" />
          </div>
          <div>
            <Label className="text-xs">Message</Label>
            <Textarea value={message} onChange={(e) => setBody(e.target.value)} rows={12} className="text-xs font-mono" />
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={sending}>Cancel</Button>
          <Button size="sm" onClick={handleSend} disabled={sending} className="gap-1.5">
            {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            {sending ? 'Sending…' : 'Send Email'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}