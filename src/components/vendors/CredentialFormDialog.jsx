import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Upload, FileText } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

const CREDENTIAL_TYPES = ['Red Seal', 'Electrical License', 'Plumbing License', 'HVAC License', 'WSIB/WCB', 'Liability Insurance', 'Vehicle Insurance', 'HST Registration', 'Business License', 'Home Depot Badge', 'Other'];
const EMPTY = { credential_type: '', credential_label: '', issuing_authority: '', credential_number: '', issue_date: '', expiry_date: '', notes: '', has_no_expiry: false };

export default function CredentialFormDialog({ open, onClose, onSave, credential, ownerName, isSaving }) {
  const [form, setForm] = useState(EMPTY);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docFile, setDocFile] = useState(null);
  const [docUrl, setDocUrl] = useState('');
  const [docName, setDocName] = useState('');

  useEffect(() => {
    if (credential) {
      setForm({
        credential_type: credential.credential_type || '',
        credential_label: credential.credential_label || '',
        issuing_authority: credential.issuing_authority || '',
        credential_number: credential.credential_number || '',
        issue_date: credential.issue_date || '',
        expiry_date: credential.expiry_date || '',
        notes: credential.notes || '',
        has_no_expiry: credential.status === 'No Expiry',
      });
      setDocUrl(credential.document_url || '');
      setDocName(credential.document_name || '');
    } else {
      setForm(EMPTY);
      setDocUrl('');
      setDocName('');
    }
    setDocFile(null);
  }, [credential, open]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocFile(file);
    setUploadingDoc(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setDocUrl(file_url);
      setDocName(file.name);
      toast.success('Document uploaded');
    } catch {
      toast.error('Failed to upload document');
    } finally {
      setUploadingDoc(false);
    }
  };

  const computeStatus = (expiryDate, hasNoExpiry, credentialType) => {
    if (hasNoExpiry) return 'No Expiry';
    if (credentialType === 'Home Depot Badge') return 'Home Depot Badged';
    if (!expiryDate) return 'Active';
    const d = new Date(expiryDate + 'T00:00:00');
    if (isNaN(d.getTime())) return 'Active';
    const daysLeft = Math.ceil((d.getTime() - Date.now()) / 86400000);
    if (daysLeft < 0) return 'Expired';
    if (daysLeft <= 30) return 'Expiring Soon';
    return 'Active';
  };

  const handleSave = () => {
    // has_no_expiry is screen-only: the saved record keeps the outcome as its
    // status ('No Expiry'), so the tick box itself is never sent.
    const { has_no_expiry, ...fields } = form;
    const status = computeStatus(form.expiry_date, has_no_expiry, form.credential_type);
    onSave({ ...fields, document_url: docUrl, document_name: docName, status });
  };

  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{credential ? 'Edit Credential' : 'Add Credential'}{ownerName ? ` — ${ownerName}` : ''}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2 max-h-[65vh] overflow-y-auto pr-1">
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Credential Type <span className="text-destructive">*</span></Label>
            <Select value={form.credential_type} onValueChange={v => set('credential_type', v)}>
              <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
              <SelectContent>{CREDENTIAL_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {form.credential_type === 'Other' && (
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Custom Label</Label>
              <Input value={form.credential_label} onChange={e => set('credential_label', e.target.value)} placeholder="Describe this credential" />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Issuing Authority</Label>
              <Input value={form.issuing_authority} onChange={e => set('issuing_authority', e.target.value)} placeholder="e.g. WSIB, TSSA, ESA" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">License / Cert #</Label>
              <Input value={form.credential_number} onChange={e => set('credential_number', e.target.value)} placeholder="Certificate number" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Issue Date</Label>
              <Input type="date" value={form.issue_date} onChange={e => set('issue_date', e.target.value)} />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Expiry Date</Label>
              <Input type="date" value={form.expiry_date} onChange={e => set('expiry_date', e.target.value)} disabled={form.has_no_expiry} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={form.has_no_expiry} onChange={e => set('has_no_expiry', e.target.checked)} className="rounded" />
            No expiry date
          </label>
          {form.credential_type === 'Home Depot Badge' && (
            <p className="text-xs text-blue-600 font-medium">✓ This credential will be marked as "Home Depot Badged"</p>
          )}
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Compliance Document</Label>
            {docUrl ? (
              <div className="flex items-center gap-2 p-2.5 bg-emerald-50 border border-emerald-200 rounded-md text-sm">
                <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                <a href={docUrl} target="_blank" rel="noopener noreferrer" className="text-emerald-700 font-medium hover:underline truncate flex-1">{docName || 'View document'}</a>
                <label className="cursor-pointer text-xs text-muted-foreground hover:text-foreground underline">
                  Replace
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={handleFileChange} className="hidden" />
                </label>
              </div>
            ) : (
              <label className="flex items-center gap-2 p-2.5 border border-dashed border-input rounded-md cursor-pointer hover:bg-muted/50 text-sm text-muted-foreground">
                {uploadingDoc ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                {uploadingDoc ? 'Uploading...' : 'Upload PDF, JPG, or PNG'}
                <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={handleFileChange} className="hidden" disabled={uploadingDoc} />
              </label>
            )}
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Notes</Label>
            <Textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={isSaving || !form.credential_type || uploadingDoc} className="gap-2">
            {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
            {credential ? 'Save Changes' : 'Add Credential'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}