import React, { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { formatCurrency } from '@/lib/quoteUtils';
import { safeFormatDate, TRADE_COLORS } from '@/lib/subcontractorPayables';
import { buildSubcontractorStatementHtml } from '@/lib/buildSubcontractorStatementHtml';
import { buildPdfFromElement } from '@/lib/exportDomToPdf';
import { toast } from 'sonner';
import { Mail, Loader2, Send, Download } from 'lucide-react';

const jobKey = (job) => `${job.quoteId}-${job.trade}`;
const num = (v) => Number(v) || 0;
const jobBalance = (job) => (job.balance !== undefined ? num(job.balance) : num(job.amount));

/**
 * Composes and sends one payment statement to a subcontractor: what is owed,
 * what has been paid, any extras and the remaining balance per job/trade.
 * Finance picks which of that subcontractor's jobs go into the statement —
 * all of them are selected by default.
 */
export default function SendSubcontractorPaymentEmailDialog({ open, onOpenChange, payable }) {
  const { user } = useAuth();
  const [to, setTo] = useState(payable?.email || '');
  const [subject, setSubject] = useState(
    `Payment statement — ${payable?.name || 'Subcontractor'}${payable?.trade ? ` (${payable.trade})` : ''}`
  );
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');

  const jobs = useMemo(() => payable?.jobs || [], [payable]);
  const allKeys = useMemo(() => jobs.map(jobKey), [jobs]);
  const [selected, setSelected] = useState(() => new Set(jobs.map(jobKey)));

  // Keep the default (everything selected) in step whenever the job list changes.
  useEffect(() => {
    setSelected(new Set(allKeys));
  }, [allKeys.join('|')]);

  const toggleJob = (key) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
    setBody(''); // rebuild the statement from the new selection
  };

  const allSelected = jobs.length > 0 && selected.size === jobs.length;
  const toggleAll = () => {
    setSelected(allSelected ? new Set() : new Set(allKeys));
    setBody('');
  };

  const selectedJobs = useMemo(
    () => jobs.filter((job) => selected.has(jobKey(job))),
    [jobs, selected]
  );

  const totals = useMemo(() => selectedJobs.reduce((acc, job) => ({
    contract: acc.contract + num(job.jobTotal),
    paid: acc.paid + num(job.paid),
    extras: acc.extras + num(job.recordedExtras),
    balance: acc.balance + jobBalance(job),
  }), { contract: 0, paid: 0, extras: 0, balance: 0 }), [selectedJobs]);

  const draft = useMemo(() => {
    if (!payable) return '';
    const rows = selectedJobs.map((job) => [
      `  ${job.quoteNumber || '—'}  |  ${job.customerName || '—'}  |  ${job.trade || '—'}  |  ${safeFormatDate(job.quoteDate)}`,
      `     Contract value: ${formatCurrency(num(job.jobTotal))}   Paid: ${formatCurrency(num(job.paid))}${num(job.recordedExtras) ? `   Extras: ${formatCurrency(num(job.recordedExtras))}` : ''}   Balance due: ${formatCurrency(jobBalance(job))}`,
    ].join('\n')).join('\n\n');

    return [
      `Hi ${payable.name},`,
      '',
      `Here is the current payment status for the work assigned to you${payable.trade ? ` (${payable.trade})` : ''}.`,
      '',
      `Total value:      ${formatCurrency(totals.contract)}`,
      `Paid to date:     ${formatCurrency(totals.paid)}`,
      ...(totals.extras > 0 ? [`Extras charged:   ${formatCurrency(totals.extras)}`] : []),
      `Balance owing:    ${formatCurrency(totals.balance)}`,
      '',
      'Jobs:',
      '',
      rows || '  No jobs selected.',
      '',
      'Please reply to this email if anything above does not match your records.',
      '',
      'Thank you,',
      'Tri Coast Home Services',
    ].join('\n');
  }, [payable, selectedJobs, totals]);

  const message = body || draft;

  const handleSend = async () => {
    if (!to.trim()) { setError('Enter the subcontractor email address.'); return; }
    if (selectedJobs.length === 0) { setError('Select at least one job to include.'); return; }
    setSending(true);
    setError('');
    try {
      // The statement PDF for the selected jobs goes out as the attachment.
      const { pdf, filename } = await buildStatementPdf();
      const attachment_base64 = String(pdf.output('datauristring')).split(',')[1];
      const res = await base44.functions.invoke('sendEmail', {
        to: to.trim(),
        subject: subject.trim() || 'Payment statement',
        body: message,
        sent_by_email: user?.email,
        attachment_name: filename,
        attachment_base64,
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

  // Renders the statement (selected jobs only) offscreen and returns the built PDF.
  const buildStatementPdf = async () => {
    const today = new Date();
    const generatedAt = today.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
    const safeName = (payable.name || 'Subcontractor').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
    const filename = `Payment-Statement-${safeName}-${today.toISOString().slice(0, 10)}.pdf`;

    const holder = document.createElement('div');
    holder.style.cssText = 'position:fixed;left:-10000px;top:0;background:#ffffff;';
    holder.innerHTML = buildSubcontractorStatementHtml({
      payable,
      jobs: selectedJobs,
      totals,
      preparedBy: user?.full_name || user?.email,
      note: body.trim(),
      generatedAt,
    });
    document.body.appendChild(holder);
    try {
      const pdf = await buildPdfFromElement(holder.firstElementChild);
      return { pdf, filename };
    } finally {
      holder.remove();
    }
  };

  const handleDownloadPdf = async () => {
    if (selectedJobs.length === 0) { setError('Select at least one job to include.'); return; }
    setDownloading(true);
    setError('');
    try {
      const { pdf, filename } = await buildStatementPdf();
      pdf.save(filename);
      toast.success('Statement PDF downloaded');
    } catch (e) {
      setError('Could not create the PDF.');
      toast.error('Could not create the PDF.');
    } finally {
      setDownloading(false);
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
            <div className="flex justify-between"><span className="text-muted-foreground">Contract value</span><span className="font-medium">{formatCurrency(totals.contract)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Paid</span><span className="font-semibold text-emerald-600">{formatCurrency(totals.paid)}</span></div>
            {totals.extras > 0 && (
              <div className="flex justify-between"><span className="text-muted-foreground">Extras</span><span className="font-semibold text-purple-600">{formatCurrency(totals.extras)}</span></div>
            )}
            <div className="flex justify-between border-t pt-1"><span className="text-muted-foreground">Balance owing</span><span className="font-semibold text-amber-600">{formatCurrency(totals.balance)}</span></div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <Label className="text-xs">Jobs included ({selectedJobs.length} of {jobs.length})</Label>
              <button type="button" onClick={toggleAll} className="text-[11px] text-primary hover:underline">
                {allSelected ? 'Clear all' : 'Select all'}
              </button>
            </div>
            <div className="max-h-40 overflow-y-auto rounded-md border divide-y">
              {jobs.length === 0 && (
                <p className="px-3 py-2 text-xs text-muted-foreground">No jobs on file.</p>
              )}
              {jobs.map((job) => {
                const key = jobKey(job);
                return (
                  <label key={key} className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-muted/40">
                    <Checkbox
                      checked={selected.has(key)}
                      onCheckedChange={() => toggleJob(key)}
                    />
                    <span className="flex-1 min-w-0 text-xs">
                      <span className="font-mono text-primary">{job.quoteNumber || '—'}</span>
                      <span className="text-muted-foreground"> · {job.customerName || '—'}</span>
                      <span className="block text-[10px] text-muted-foreground">{safeFormatDate(job.quoteDate)}</span>
                    </span>
                    <Badge className={`text-[10px] ${TRADE_COLORS[job.trade] || 'bg-slate-50 text-slate-700'}`}>{job.trade}</Badge>
                    <span className="text-xs font-semibold w-20 text-right">{formatCurrency(jobBalance(job))}</span>
                  </label>
                );
              })}
            </div>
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
            <p className="mt-1 text-[11px] text-muted-foreground">
              The statement PDF for the selected jobs is attached automatically.
            </p>
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={sending || downloading}>Cancel</Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleDownloadPdf}
            disabled={sending || downloading || selectedJobs.length === 0}
            className="gap-1.5"
          >
            {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            {downloading ? 'Preparing…' : 'Download PDF'}
          </Button>
          <Button size="sm" onClick={handleSend} disabled={sending || downloading || selectedJobs.length === 0} className="gap-1.5">
            {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            {sending ? 'Sending…' : 'Send Email'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}