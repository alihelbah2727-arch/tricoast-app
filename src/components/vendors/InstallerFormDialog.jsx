import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Paperclip, X, Upload } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

const INSTALLER_TRADES = ['Carpentry', 'Countertops', 'Glass', 'Labour', 'Multiple', 'Painting', 'Remediation', 'Tile'];
const EMPTY = { 
  name: '', trade: '', email: '', phone: '', notes: '', capacity: 5,
  liability_insurance_expiry: '', wsib_expiry: '', license_expiry: '',
  liability_insurance_document_url: '', liability_insurance_document_name: '',
  wsib_document_url: '', wsib_document_name: '',
  license_document_url: '', license_document_name: '',
};

export default function InstallerFormDialog({ open, onClose, onSave, installer, vendorName, isSaving }) {
  const [form, setForm] = useState(EMPTY);
  const [uploading, setUploading] = useState({ wsib: false, license: false, liability_insurance: false });
  const wsibInputRef = useRef(null);
  const licenseInputRef = useRef(null);
  const liabilityInsuranceInputRef = useRef(null);

  const handleFileUpload = async (file, type) => {
    if (!file) return;
    
    setUploading(prev => ({ ...prev, [type]: true }));
    
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setForm(f => ({
        ...f,
        [`${type}_document_url`]: file_url,
        [`${type}_document_name`]: file.name,
      }));
      const labels = { wsib: 'WSIB', license: 'License', liability_insurance: 'Liability insurance' };
      toast.success(`${labels[type] || type} badge uploaded`);
    } catch (error) {
      const labels = { wsib: 'WSIB', license: 'license', liability_insurance: 'liability insurance' };
      toast.error(`Failed to upload ${labels[type] || type} badge`);
    } finally {
      setUploading(prev => ({ ...prev, [type]: false }));
    }
  };

  const handleRemoveDocument = (type) => {
    setForm(f => ({
      ...f,
      [`${type}_document_url`]: '',
      [`${type}_document_name`]: '',
    }));
    if (type === 'wsib' && wsibInputRef.current) wsibInputRef.current.value = '';
    if (type === 'license' && licenseInputRef.current) licenseInputRef.current.value = '';
    if (type === 'liability_insurance' && liabilityInsuranceInputRef.current) liabilityInsuranceInputRef.current.value = '';
  };

  useEffect(() => {
    if (installer) {
      setForm({
        name: installer.name || '',
        trade: installer.trade || '',
        email: installer.email || '',
        phone: installer.phone || '',
        notes: installer.notes || '',
        capacity: installer.capacity ?? 5,
        liability_insurance_expiry: installer.liability_insurance_expiry || '',
        wsib_expiry: installer.wsib_expiry || '',
        license_expiry: installer.license_expiry || '',
        liability_insurance_document_url: installer.liability_insurance_document_url || '',
        liability_insurance_document_name: installer.liability_insurance_document_name || '',
        wsib_document_url: installer.wsib_document_url || '',
        wsib_document_name: installer.wsib_document_name || '',
        license_document_url: installer.license_document_url || '',
        license_document_name: installer.license_document_name || '',
      });
    } else {
      setForm(EMPTY);
    }
  }, [installer, open]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{installer ? 'Edit Installer' : `Add Installer`}{vendorName ? ` — ${vendorName}` : ''}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Full Name <span className="text-destructive">*</span></Label>
            <Input value={form.name} onChange={e => set('name', e.target.value)} placeholder="Jane Doe" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Trade</Label>
            <Select value={form.trade} onValueChange={v => set('trade', v)}>
              <SelectTrigger><SelectValue placeholder="Select trade" /></SelectTrigger>
              <SelectContent>{INSTALLER_TRADES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Email</Label>
              <Input type="email" value={form.email} onChange={e => set('email', e.target.value)} placeholder="installer@email.com" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Phone</Label>
              <Input value={form.phone} onChange={e => set('phone', e.target.value)} placeholder="(416) 555-0000" />
            </div>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Notes</Label>
            <Textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2} placeholder="Certifications, notes..." />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Job Capacity</Label>
            <Input type="number" value={form.capacity} onChange={e => set('capacity', parseInt(e.target.value) || 0)} placeholder="5" min="0" />
            <p className="text-xs text-muted-foreground mt-1">Max simultaneous jobs this installer can handle</p>
          </div>

          {/* Compliance Badges */}
          <div className="pt-1 border-t space-y-3">
            <p className="text-xs font-semibold text-muted-foreground">Badges & Certifications</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Liability Insurance Expiry</Label>
                <Input type="date" value={form.liability_insurance_expiry} onChange={e => set('liability_insurance_expiry', e.target.value)} />
                <div className="mt-2">
                  <Label className="text-xs text-muted-foreground mb-1 block">Liability Insurance Badge</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      ref={liabilityInsuranceInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={e => handleFileUpload(e.target.files[0], 'liability_insurance')}
                      disabled={uploading.liability_insurance}
                      className="text-xs"
                    />
                    {uploading.liability_insurance && <Button variant="ghost" size="icon" className="h-8 w-8"><Upload className="w-4 h-4 animate-spin" /></Button>}
                  </div>
                  {form.liability_insurance_document_name && (
                    <div className="flex items-center gap-2 mt-1.5 text-xs bg-emerald-50 border border-emerald-200 rounded px-2 py-1">
                      <Paperclip className="w-3 h-3 text-emerald-600" />
                      <span className="text-emerald-700 truncate flex-1">{form.liability_insurance_document_name}</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-red-600 hover:text-red-700 hover:bg-red-100"
                        onClick={() => handleRemoveDocument('liability_insurance')}
                      >
                        <X className="w-3 h-3" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">WSIB Expiry</Label>
                <Input type="date" value={form.wsib_expiry} onChange={e => set('wsib_expiry', e.target.value)} />
                <div className="mt-2">
                  <Label className="text-xs text-muted-foreground mb-1 block">WSIB Badge</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      ref={wsibInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={e => handleFileUpload(e.target.files[0], 'wsib')}
                      disabled={uploading.wsib}
                      className="text-xs"
                    />
                    {uploading.wsib && <Button variant="ghost" size="icon" className="h-8 w-8"><Upload className="w-4 h-4 animate-spin" /></Button>}
                  </div>
                  {form.wsib_document_name && (
                    <div className="flex items-center gap-2 mt-1.5 text-xs bg-emerald-50 border border-emerald-200 rounded px-2 py-1">
                      <Paperclip className="w-3 h-3 text-emerald-600" />
                      <span className="text-emerald-700 truncate flex-1">{form.wsib_document_name}</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-red-600 hover:text-red-700 hover:bg-red-100"
                        onClick={() => handleRemoveDocument('wsib')}
                      >
                        <X className="w-3 h-3" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">License Expiry</Label>
                <Input type="date" value={form.license_expiry} onChange={e => set('license_expiry', e.target.value)} />
                <div className="mt-2">
                  <Label className="text-xs text-muted-foreground mb-1 block">License Badge</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      ref={licenseInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={e => handleFileUpload(e.target.files[0], 'license')}
                      disabled={uploading.license}
                      className="text-xs"
                    />
                    {uploading.license && <Button variant="ghost" size="icon" className="h-8 w-8"><Upload className="w-4 h-4 animate-spin" /></Button>}
                  </div>
                  {form.license_document_name && (
                    <div className="flex items-center gap-2 mt-1.5 text-xs bg-emerald-50 border border-emerald-200 rounded px-2 py-1">
                      <Paperclip className="w-3 h-3 text-emerald-600" />
                      <span className="text-emerald-700 truncate flex-1">{form.license_document_name}</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-red-600 hover:text-red-700 hover:bg-red-100"
                        onClick={() => handleRemoveDocument('license')}
                      >
                        <X className="w-3 h-3" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onSave(form)} disabled={isSaving || !form.name.trim()} className="gap-2">
            {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
            {installer ? 'Save Changes' : 'Add Installer'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}