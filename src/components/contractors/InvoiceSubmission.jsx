import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { FileText, ChevronDown, ChevronUp, Plus, CheckCircle2, Clock, XCircle, Paperclip, Loader2, AlertTriangle } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';

const STATUS_STYLES = {
  pending:  { label: 'Pending Review', color: 'text-amber-600 bg-amber-50 border-amber-200', icon: Clock },
  approved: { label: 'Approved',       color: 'text-emerald-600 bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  rejected: { label: 'Rejected',       color: 'text-red-600 bg-red-50 border-red-200', icon: XCircle },
};

const EMPTY = { quote_id: '', invoice_date: '', description: '', invoice_number: '', file_url: '', file_name: '' };

export default function InvoiceSubmission({ quotes, contractorEmail, contractorName, standalone = false }) {
  const queryClient = useQueryClient();
  // On its own Invoicing page the section is always expanded with a plain title;
  // inside the dashboard it stays a collapsible panel.
  const [open, setOpen] = useState(standalone);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const { data: invoices = [] } = useQuery({
    queryKey: ['contractor-invoices', contractorEmail],
    queryFn: () => base44.entities.ContractorInvoice.filter({ contractor_email: contractorEmail }),
    enabled: !!contractorEmail && open,
  });

  // Bi-weekly pay weeks anchored to July 27, 2026 (Sunday start)
  // Pay week: Sun–Sat, every other week starting July 27
  const isActivePayWeek = () => {
    const now = new Date();
    // Anchor: Sunday July 27, 2026
    const anchor = new Date('2026-07-27T00:00:00');
    // Get the start of the current week (Sunday)
    const day = now.getDay(); // 0=Sun
    const weekStart = new Date(now);
    weekStart.setHours(0, 0, 0, 0);
    weekStart.setDate(now.getDate() - day);
    // Weeks since anchor
    const msPerWeek = 7 * 24 * 60 * 60 * 1000;
    const weeksSinceAnchor = Math.round((weekStart - anchor) / msPerWeek);
    // Pay week if even number of weeks from anchor (0, 2, 4, ...)
    return weeksSinceAnchor >= 0 && weeksSinceAnchor % 2 === 0;
  };

  // Returns: null | 'weekend_reminder' | 'monday_warning' | 'past_cutoff'
  const getPayWeekAlert = () => {
    if (!isActivePayWeek()) return null;
    const now = new Date();
    const day = now.getDay(); // 0=Sun,1=Mon,2=Tue,3=Wed,4=Thu,5=Fri,6=Sat
    const hours = now.getHours();
    const minutes = now.getMinutes();
    if (day === 6) return 'weekend_reminder'; // Saturday
    if (day === 0) return 'weekend_reminder'; // Sunday (start of pay week)
    if (day === 1) {
      if (hours < 23 || (hours === 23 && minutes < 59)) return 'monday_warning';
      return 'past_cutoff';
    }
    if (day >= 2 && day <= 5) return 'past_cutoff'; // Tue–Fri
    return null;
  };

  // Returns true if it's an active pay week AND past Monday 11:59 PM
  const isPastCutoff = () => {
    if (!isActivePayWeek()) return false;
    const now = new Date();
    const day = now.getDay(); // 0=Sun, 1=Mon, 2=Tue...
    const hours = now.getHours();
    const minutes = now.getMinutes();
    if (day === 0) return false; // Sunday = start of pay week, before cutoff
    if (day === 1 && (hours < 23 || (hours === 23 && minutes < 59))) return false; // Mon before 11:59 PM
    if (day === 1 && (hours > 23 || (hours === 23 && minutes >= 59))) return true;  // Mon at/after 11:59 PM
    if (day >= 2 && day <= 5) return true; // Tue–Fri of pay week
    return false; // Sat/Sun after pay week ends
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setUploading(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    const now = new Date();
    const timestamp = now.toLocaleString('en-CA', { weekday: 'long', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
    setForm(f => ({ ...f, file_url, file_name: file.name, upload_timestamp: timestamp, past_cutoff: isPastCutoff() }));
    setUploading(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.invoice_date) {
      toast.error('Please fill in the invoice date.');
      return;
    }

    setSaving(true);
    const selectedQuote = quotes.find(q => q.id === form.quote_id);

    // Extract structured amounts from the uploaded invoice file so finance
    // gets the same breakdown they'd get from a manual receipt upload.
    let extracted = {};
    if (form.file_url) {
      try {
        const extractResult = await base44.integrations.Core.ExtractDataFromUploadedFile({
          file_url: form.file_url,
          json_schema: {
            type: 'object',
            properties: {
              vendor_name: { type: 'string' },
              receipt_date: { type: 'string' },
              subtotal: { type: 'number' },
              tax_amount: { type: 'number' },
              total_amount: { type: 'number' },
            },
          },
        });
        if (extractResult.status === 'success' && extractResult.output) extracted = extractResult.output;
      } catch (err) {
        // Best-effort — submission proceeds even if extraction fails.
        console.warn('Invoice extraction failed', err);
      }
    }
    const extractedTotal = Number(extracted.total_amount) || 0;

    await base44.entities.ContractorInvoice.create({
      contractor_email: contractorEmail,
      contractor_name: contractorName,
      quote_id: form.quote_id || null,
      quote_number: selectedQuote?.quote_number || null,
      customer_name: selectedQuote?.customer_name || null,
      invoice_number: form.invoice_number || `INV-${Date.now()}`,
      invoice_date: form.invoice_date,
      total_amount: extractedTotal,
      description: form.description,
      file_url: form.file_url || null,
      file_name: form.file_name || null,
      status: 'pending',
    });

    // Mirror the contractor's invoice as a Receipt so finance sees it in the
    // Receipt Breakdown page (categorized as Labour) without a second upload.
    if (form.file_url) {
      try {
        const invoiceRef = form.invoice_number || `INV-${Date.now()}`;
        const custRef = selectedQuote?.customer_name ? ` · ${selectedQuote.customer_name}` : '';
        await base44.entities.Receipt.create({
          file_name: form.file_name || invoiceRef,
          file_url: form.file_url,
          vendor_name: extracted.vendor_name || contractorName || '',
          receipt_date: extracted.receipt_date || form.invoice_date,
          subtotal: Number(extracted.subtotal) || 0,
          tax_amount: Number(extracted.tax_amount) || 0,
          total_amount: extractedTotal,
          category: 'Labour',
          notes: `Contractor invoice ${invoiceRef}${custRef}`,
        });
        queryClient.invalidateQueries({ queryKey: ['receipts'] });
      } catch (err) {
        console.warn('Failed to create Receipt from contractor invoice', err);
      }
    }

    queryClient.invalidateQueries({ queryKey: ['contractor-invoices', contractorEmail] });
    setForm(EMPTY);
    setShowForm(false);
    setSaving(false);
    toast.success('Invoice submitted for review.');
  };

  return (
    <div className={standalone ? '' : 'border-t'}>
      {standalone ? (
        <div className="flex items-center gap-2 px-5 py-3 border-b">
          <FileText className="w-4 h-4 text-slate-500" />
          <span className="text-sm font-semibold text-slate-700">Invoices</span>
          {invoices.length > 0 && (
            <span className="text-xs bg-muted text-muted-foreground px-1.5 py-0.5 rounded-full">{invoices.length}</span>
          )}
        </div>
      ) : (
        <button
          className="w-full flex items-center justify-between px-5 py-3 hover:bg-muted/20 transition-colors"
          onClick={() => setOpen(o => !o)}
        >
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-slate-500" />
            <span className="text-sm font-semibold text-slate-700">Invoices</span>
            {invoices.length > 0 && (
              <span className="text-xs bg-muted text-muted-foreground px-1.5 py-0.5 rounded-full">{invoices.length}</span>
            )}
          </div>
          {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </button>
      )}

      {open && (
        <div className="px-5 pb-5 space-y-3">
          {/* Pay week reminder banner */}
          {(() => {
            const alert = getPayWeekAlert();
            if (!alert) return null;
            if (alert === 'weekend_reminder') return (
              <div className="flex items-start gap-2 px-3 py-2.5 bg-blue-50 border border-blue-200 rounded-lg">
                <Clock className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-blue-800">📅 Pay Week Reminder</p>
                  <p className="text-xs text-blue-700 mt-0.5">This is a pay week! Please upload your invoice <strong>before Monday 11:59 PM</strong> to ensure timely processing.</p>
                </div>
              </div>
            );
            if (alert === 'monday_warning') return (
              <div className="flex items-start gap-2 px-3 py-2.5 bg-amber-50 border border-amber-300 rounded-lg">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-amber-800">⏰ Today is the Deadline!</p>
                  <p className="text-xs text-amber-700 mt-0.5">Invoice cut-off is <strong>tonight at 11:59 PM</strong>. Submit your invoice now to avoid delays in payment.</p>
                </div>
              </div>
            );
            return null; // past_cutoff handled on file attach
          })()}
          {/* Past invoices */}
          {invoices.length > 0 && (
            <div className="space-y-2">
              {invoices.map(inv => {
                const s = STATUS_STYLES[inv.status] || STATUS_STYLES.pending;
                const Icon = s.icon;
                return (
                  <div key={inv.id} className="flex items-center justify-between px-3 py-2 rounded-lg border bg-white gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">{inv.invoice_number}</p>
                      <p className="text-xs text-muted-foreground">
                        {inv.invoice_date ? format(parseISO(inv.invoice_date), 'MMM d, yyyy') : ''}
                        {inv.customer_name ? ` · ${inv.customer_name}` : ''}
                      </p>
                      {inv.description && <p className="text-xs text-muted-foreground truncate">{inv.description}</p>}
                      {inv.file_url && (
                        <a href={inv.file_url} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-600 hover:underline flex items-center gap-1">
                          <Paperclip className="w-3 h-3" />{inv.file_name || 'View attachment'}
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-semibold">${inv.total_amount?.toFixed(2)}</span>
                      <span className={`flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${s.color}`}>
                        <Icon className="w-3 h-3" />{s.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* New invoice form */}
          {showForm ? (
            <form onSubmit={handleSubmit} className="space-y-3 bg-slate-50 rounded-lg border p-4">
              <p className="text-sm font-semibold">New Invoice</p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Invoice #</label>
                  <input className="w-full border rounded-md px-3 py-1.5 text-sm" placeholder="Auto-generated" value={form.invoice_number} onChange={e => setForm(f => ({ ...f, invoice_number: e.target.value }))} />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Date *</label>
                  <input type="date" required className="w-full border rounded-md px-3 py-1.5 text-sm" value={form.invoice_date} onChange={e => setForm(f => ({ ...f, invoice_date: e.target.value }))} />
                </div>
              </div>

              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Linked Job (optional)</label>
                <select className="w-full border rounded-md px-3 py-1.5 text-sm bg-white" value={form.quote_id} onChange={e => setForm(f => ({ ...f, quote_id: e.target.value }))}>
                  <option value="">— No specific job —</option>
                  {quotes.map(q => (
                    <option key={q.id} value={q.id}>{q.quote_number} — {q.customer_name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Description / Notes</label>
                <textarea className="w-full border rounded-md px-3 py-1.5 text-sm resize-none" rows={2} placeholder="Work performed, materials, etc." value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
              </div>

              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Attach Invoice File (optional)</label>
                {form.file_url ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg">
                      <Paperclip className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="text-sm text-emerald-700 truncate flex-1">{form.file_name}</span>
                      <button type="button" className="text-xs text-red-500 hover:underline shrink-0" onClick={() => setForm(f => ({ ...f, file_url: '', file_name: '', past_cutoff: false, upload_timestamp: '' }))}>Remove</button>
                    </div>
                    {form.past_cutoff && (
                      <div className="flex items-start gap-2 px-3 py-2.5 bg-amber-50 border border-amber-300 rounded-lg">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-xs font-semibold text-amber-800">⚠️ Late Submission — Past Cut-off</p>
                          <p className="text-xs text-amber-700 mt-0.5">
                            Invoices must be submitted by <strong>Monday 11:59 PM</strong>. This file was attached on <strong>{form.upload_timestamp}</strong> and may not be processed until the following week.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <label className="flex items-center gap-2 cursor-pointer border border-dashed rounded-lg px-3 py-2 hover:bg-muted/30 transition-colors">
                    <input type="file" accept=".pdf,.png,.jpg,.jpeg,.xlsx,.csv" className="hidden" onChange={handleFileUpload} disabled={uploading} />
                    {uploading ? <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /> : <Paperclip className="w-4 h-4 text-muted-foreground" />}
                    <span className="text-sm text-muted-foreground">{uploading ? 'Uploading...' : 'Click to attach PDF, image, or spreadsheet'}</span>
                  </label>
                )}
              </div>

              <div className="flex gap-2 justify-end">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowForm(false)}>Cancel</Button>
                <Button type="submit" size="sm" disabled={saving}>{saving ? 'Submitting...' : 'Submit Invoice'}</Button>
              </div>
            </form>
          ) : (
            <Button variant="outline" size="sm" className="gap-1.5 w-full" onClick={() => setShowForm(true)}>
              <Plus className="w-4 h-4" /> Submit New Invoice
            </Button>
          )}
        </div>
      )}
    </div>
  );
}