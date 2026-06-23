import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Upload, FileText, X, Loader2, ExternalLink } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';

const CONTRACTOR_TRADES = ['General', 'Plumbing', 'Electrical', 'HVAC'];
const SUBCONTRACTOR_TRADES = ['Carpentry', 'Countertops', 'Electrical', 'Glass', 'HVAC', 'Labour', 'Multiple', 'Painting', 'Plumbing', 'Remediation', 'Tile'];

export default function ContractorFormDialog({ open, onOpenChange, editing, onSave, isSubcontractorTab }) {
  const [form, setForm] = React.useState({ name: '', trade: 'General', email: '', phone: '', region: '', notes: '', documents: [] });
  const [uploadingDoc, setUploadingDoc] = React.useState(false);
  const [docLabel, setDocLabel] = React.useState('');

  const TRADES = isSubcontractorTab ? SUBCONTRACTOR_TRADES : CONTRACTOR_TRADES;

  React.useEffect(() => {
    if (editing) {
      setForm({ 
        name: editing.name || '', 
        trade: editing.trade || TRADES[0], 
        email: editing.email || '', 
        phone: editing.phone || '', 
        region: editing.region || '', 
        notes: editing.notes || '', 
        documents: editing.documents || [] 
      });
    } else {
      setForm({ name: '', trade: TRADES[0], email: '', phone: '', region: '', notes: '', documents: [] });
    }
  }, [editing, open, isSubcontractorTab]);

  const handleDocUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setUploadingDoc(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    const newDoc = {
      name: file.name,
      label: docLabel || file.name,
      url: file_url,
      file_type: file.type,
      uploaded_date: new Date().toISOString(),
    };
    setForm(f => ({ ...f, documents: [...(f.documents || []), newDoc] }));
    setDocLabel('');
    setUploadingDoc(false);
    toast.success('Document uploaded');
  };

  const removeDoc = (idx) => {
    setForm(f => ({ ...f, documents: f.documents.filter((_, i) => i !== idx) }));
  };

  const handleSave = () => {
    if (!form.name.trim()) { toast.error('Name is required'); return; }
    onSave(form);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit' : 'Add'} {isSubcontractorTab ? 'Subcontractor' : 'Contractor'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div>
            <label className="text-sm font-medium mb-1.5 block">Name *</label>
            <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Company or contractor name" />
          </div>
          <div>
            <label className="text-sm font-medium mb-1.5 block">Trade</label>
            <Select value={form.trade} onValueChange={v => setForm(f => ({ ...f, trade: v }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {TRADES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium mb-1.5 block">Email</label>
              <Input value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder="email@example.com" type="email" />
            </div>
            <div>
              <label className="text-sm font-medium mb-1.5 block">Phone</label>
              <Input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="555-555-5555" />
            </div>
          </div>
          <div>
            <label className="text-sm font-medium mb-1.5 block">Region</label>
            <Input value={form.region} onChange={e => setForm(f => ({ ...f, region: e.target.value }))} placeholder="e.g. Ontario, BC" />
          </div>
          <div>
            <label className="text-sm font-medium mb-1.5 block">Notes</label>
            <Input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Additional notes" />
          </div>

          {/* Documents */}
          <div>
            <label className="text-sm font-medium mb-2 block flex items-center gap-1.5">
              <FileText className="w-4 h-4" /> Documents &amp; Certifications
            </label>

            {(form.documents || []).length > 0 && (
              <div className="space-y-2 mb-3">
                {form.documents.map((doc, idx) => (
                  <div key={idx} className="flex items-center gap-2 p-2 rounded-lg border bg-muted/30 text-sm">
                    <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{doc.label || doc.name}</p>
                      {doc.uploaded_date && (
                        <p className="text-xs text-muted-foreground">
                          {format(new Date(doc.uploaded_date), 'MMM d, yyyy')}
                        </p>
                      )}
                    </div>
                    <a href={doc.url} target="_blank" rel="noreferrer" className="text-primary hover:text-primary/80 shrink-0" title="Open">
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button onClick={() => removeDoc(idx)} className="text-destructive hover:text-destructive/80 shrink-0">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <Input
                value={docLabel}
                onChange={e => setDocLabel(e.target.value)}
                placeholder="Label (e.g. Insurance, WSIB, Red Seal)"
                className="flex-1 text-sm"
              />
              <label className={`flex items-center gap-1.5 px-3 py-2 rounded-md border text-sm cursor-pointer transition-colors ${uploadingDoc ? 'opacity-50 pointer-events-none' : 'hover:bg-muted/60'}`}>
                {uploadingDoc ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                Upload
                <input type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" onChange={handleDocUpload} />
              </label>
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave}>Save</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}