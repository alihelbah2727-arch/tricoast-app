import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FileText, ChevronDown, ChevronUp, Plus, CheckCircle2, Clock, XCircle, Paperclip, Loader2 } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';

const STATUS_STYLES = {
  pending:  { label: 'Pending Review', color: 'text-amber-600 bg-amber-50 border-amber-200', icon: Clock },
  approved: { label: 'Approved',       color: 'text-emerald-600 bg-emerald-50 border-emerald-200', icon: CheckCircle2 },
  rejected: { label: 'Rejected',       color: 'text-red-600 bg-red-50 border-red-200', icon: XCircle },
};

const EMPTY = { quote_id: '', invoice_date: '', hours: '', rate: '', description: '', invoice_number: '', file_url: '', file_name: '' };

export default function InvoiceSubmission({ quotes, contractorEmail, contractorName }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const { data: invoices = [] } = useQuery({
    queryKey: ['contractor-invoices', contractorEmail],
    queryFn: () => base44.entities.ContractorInvoice.filter({ contractor_email: contractorEmail }),
    enabled: !!contractorEmail && open,
  });

  const total = form.hours && form.rate ? (parseFloat(form.hours) * parseFloat(form.rate)).toFixed(2) : null;

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setUploading(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    setForm(f => ({ ...f, file_url, file_name: file.name }));
    setUploading(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.invoice_date) {
      toast.error('Please fill in the invoice date.');
      return;
    }
    if (!form.file_url && (!form.hours || !form.rate)) {
      toast.error('Please enter hours & rate, or upload an invoice file.');
      return;
    }
    setSaving(true);
    const selectedQuote = quotes.find(q => q.id === form.quote_id);
    await base44.entities.ContractorInvoice.create({
      contractor_email: contractorEmail,
      contractor_name: contractorName,
      quote_id: form.quote_id || null,
      quote_number: selectedQuote?.quote_number || null,
      customer_name: selectedQuote?.customer_name || null,
      invoice_number: form.invoice_number || `INV-${Date.now()}`,
      invoice_date: form.invoice_date,
      hours: parseFloat(form.hours) || 0,
      rate: parseFloat(form.rate) || 0,
      total_amount: (parseFloat(form.hours) || 0) * (parseFloat(form.rate) || 0),
      description: form.description,
      file_url: form.file_url || null,
      file_name: form.file_name || null,
      status: 'pending',
    });
    queryClient.invalidateQueries({ queryKey: ['contractor-invoices', contractorEmail] });
    setForm(EMPTY);
    setShowForm(false);
    setSaving(false);
    toast.success('Invoice submitted for review.');
  };

  return (
    <div className="border-t">
      <button
        className="w-full flex items-center justify-between px-5 py-3 hover:bg-muted/20 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-slate-500" />
          <span className="text-sm font-semibold text-slate-700">Invoices & Timesheets</span>
          {invoices.length > 0 && (
            <span className="text-xs bg-muted text-muted-foreground px-1.5 py-0.5 rounded-full">{invoices.length}</span>
          )}
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-5 pb-5 space-y-3">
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
                        {inv.hours ? ` · ${inv.hours}h` : ''}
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
              <p className="text-sm font-semibold">New Invoice / Timesheet</p>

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

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Hours *</label>
                  <input type="number" min="0" step="0.5" required className="w-full border rounded-md px-3 py-1.5 text-sm" placeholder="e.g. 8" value={form.hours} onChange={e => setForm(f => ({ ...f, hours: e.target.value }))} />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Rate ($/hr) *</label>
                  <input type="number" min="0" step="0.01" required className="w-full border rounded-md px-3 py-1.5 text-sm" placeholder="e.g. 75" value={form.rate} onChange={e => setForm(f => ({ ...f, rate: e.target.value }))} />
                </div>
              </div>

              {total && (
                <div className="flex items-center justify-between px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg">
                  <span className="text-sm text-emerald-700">Total</span>
                  <span className="text-lg font-bold text-emerald-700">${total}</span>
                </div>
              )}

              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Description / Notes</label>
                <textarea className="w-full border rounded-md px-3 py-1.5 text-sm resize-none" rows={2} placeholder="Work performed, materials, etc." value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
              </div>

              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Attach Invoice File (optional)</label>
                {form.file_url ? (
                  <div className="flex items-center gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg">
                    <Paperclip className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="text-sm text-emerald-700 truncate flex-1">{form.file_name}</span>
                    <button type="button" className="text-xs text-red-500 hover:underline shrink-0" onClick={() => setForm(f => ({ ...f, file_url: '', file_name: '' }))}>Remove</button>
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
              <Plus className="w-4 h-4" /> Submit New Invoice / Timesheet
            </Button>
          )}
        </div>
      )}
    </div>
  );
}