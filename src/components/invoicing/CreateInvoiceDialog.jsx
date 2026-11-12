import React, { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Paperclip, Loader2, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { isPastCutoff } from '@/lib/invoicePayWeek';
import { formatCurrency } from '@/lib/quoteUtils';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
const today = () => new Date().toISOString().slice(0, 10);

const field = 'w-full border rounded-md px-3 py-1.5 text-sm';
const label = 'text-xs text-muted-foreground mb-1 block';

export default function CreateInvoiceDialog({
  open, onOpenChange, jobs = [], defaultJobId = '', defaultTrade = '',
  contractorEmail, contractorName, onCreated, lockJob = false,
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ quote_id: '', trade: '', invoice_number: '', invoice_date: today(), amount: '', description: '' });
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm({
      quote_id: defaultJobId || '',
      trade: defaultTrade || '',
      invoice_number: '',
      invoice_date: today(),
      amount: '',
      description: '',
    });
    setFile(null);
  }, [open, defaultJobId, defaultTrade]);

  const selectedJob = useMemo(() => jobs.find((j) => j.id === form.quote_id), [jobs, form.quote_id]);
  const tradeOptions = selectedJob?.trades?.length ? selectedJob.trades : TRADES;

  const handleFile = async (e) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setUploading(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file: picked });
      setFile({ url: file_url, name: picked.name });
    } catch (err) {
      toast.error('Could not upload that file.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const amount = Number(form.amount);
    if (!form.invoice_date) return toast.error('Please enter the invoice date.');
    if (!amount || amount <= 0) return toast.error('Please enter the invoice amount.');

    setSaving(true);
    const invoiceNumber = form.invoice_number.trim() || `INV-${Date.now()}`;
    try {
      await base44.entities.ContractorInvoice.create({
        contractor_email: contractorEmail,
        contractor_name: contractorName,
        quote_id: form.quote_id || null,
        quote_number: selectedJob?.quoteNumber || null,
        customer_name: selectedJob?.customerName || null,
        invoice_number: invoiceNumber,
        invoice_date: form.invoice_date,
        trade: form.trade || null,
        total_amount: amount,
        description: form.description,
        file_url: file?.url || null,
        file_name: file?.name || null,
        status: 'pending',
      });

      // Mirror the invoice as a Receipt so Finance sees it in Receipt Breakdown.
      if (file?.url) {
        try {
          const custRef = selectedJob?.customerName ? ` · ${selectedJob.customerName}` : '';
          await base44.entities.Receipt.create({
            file_name: file.name || invoiceNumber,
            file_url: file.url,
            vendor_name: contractorName || '',
            receipt_date: form.invoice_date,
            subtotal: amount,
            tax_amount: 0,
            total_amount: amount,
            category: 'Labour',
            notes: `Contractor invoice ${invoiceNumber}${custRef}`,
          });
          queryClient.invalidateQueries({ queryKey: ['receipts'] });
        } catch (err) {
          // Receipt mirroring is best-effort; the invoice is already saved.
        }
      }

      queryClient.invalidateQueries({ queryKey: ['subcontractor-invoicing'] });
      if (onCreated) onCreated();
      toast.success('Invoice submitted for review.');
      onOpenChange(false);
    } catch (err) {
      toast.error('Could not submit the invoice.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New Invoice</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          {lockJob ? (
            selectedJob && (
              <div>
                <label className={label}>Job</label>
                <p className="text-sm font-medium px-3 py-1.5 rounded-md bg-muted/50 border">{selectedJob.quoteNumber} — {selectedJob.customerName}</p>
              </div>
            )
          ) : (
            <div>
              <label className={label}>Job</label>
              <select
                className={`${field} bg-white`}
                value={form.quote_id}
                onChange={(e) => setForm((f) => ({ ...f, quote_id: e.target.value, trade: '' }))}
              >
                <option value="">— No specific job —</option>
                {jobs.map((job) => (
                  <option key={job.id} value={job.id}>{job.quoteNumber} — {job.customerName}</option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Trade</label>
              <select className={`${field} bg-white`} value={form.trade} onChange={(e) => setForm((f) => ({ ...f, trade: e.target.value }))}>
                <option value="">— Select trade —</option>
                {tradeOptions.map((trade) => <option key={trade} value={trade}>{trade}</option>)}
              </select>
            </div>
            <div>
              <label className={label}>Invoice #</label>
              <input className={field} placeholder="Auto-generated" value={form.invoice_number} onChange={(e) => setForm((f) => ({ ...f, invoice_number: e.target.value }))} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Invoice date *</label>
              <input type="date" required className={field} value={form.invoice_date} onChange={(e) => setForm((f) => ({ ...f, invoice_date: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Amount *</label>
              <input
                type="number" min="0" step="0.01" required className={field}
                placeholder="0.00" value={form.amount}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <label className={label}>Description / Notes</label>
            <textarea
              className={`${field} resize-none`} rows={2}
              placeholder="Work performed, materials, etc."
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>

          <div>
            <label className={label}>Attach invoice file (optional)</label>
            {file ? (
              <div className="flex items-center gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg">
                <Paperclip className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-sm text-emerald-700 truncate flex-1">{file.name}</span>
                <button type="button" className="text-xs text-red-500 hover:underline shrink-0" onClick={() => setFile(null)}>Remove</button>
              </div>
            ) : (
              <label className="flex items-center gap-2 cursor-pointer border border-dashed rounded-lg px-3 py-2 hover:bg-muted/30 transition-colors">
                <input type="file" accept=".pdf,.png,.jpg,.jpeg,.xlsx,.csv" className="hidden" onChange={handleFile} disabled={uploading} />
                {uploading ? <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /> : <Paperclip className="w-4 h-4 text-muted-foreground" />}
                <span className="text-sm text-muted-foreground">{uploading ? 'Uploading…' : 'Click to attach PDF, image, or spreadsheet'}</span>
              </label>
            )}
            {file && isPastCutoff() && (
              <div className="mt-2 flex items-start gap-2 px-3 py-2 bg-amber-50 border border-amber-300 rounded-lg">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-700">
                  Past this pay week's <strong>Monday 11:59 PM</strong> cut-off — this invoice may not be processed until the following pay week.
                </p>
              </div>
            )}
          </div>

          {selectedJob && form.amount && (
            <p className="text-xs text-muted-foreground">
              Billing {formatCurrency(Number(form.amount))} against {selectedJob.quoteNumber}
              {form.trade ? ` · ${form.trade}` : ''}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" size="sm" disabled={saving || uploading}>
              {saving ? 'Submitting…' : 'Submit Invoice'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}