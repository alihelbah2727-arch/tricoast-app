import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Paperclip, X, Upload, Plus } from 'lucide-react';
import DateInput from '@/components/ui/DateInput';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

const SUBCONTRACTOR_TRADES = ['Carpentry', 'Countertops', 'Electrical', 'Glass', 'General Contractor', 'HVAC', 'Labour', 'Painting', 'Plumbing', 'Remediation', 'Tile'];
const EMPTY = {
  name: '', trade: '', contact_person: '', email: '', phone: '', address: '', region: '', notes: '',
  compliance_status: 'Pending', parent_subcontractor_id: '',
  liability_insurance_expiry: '', wsib_expiry: '', license_number: '', hst_number: '',
  home_depot_badges: [],
  contacts: [],
};

export default function SubcontractorFormDialog({ open, onClose, onSave, subcontractor, isSaving }) {
  const [form, setForm] = useState(EMPTY);
  const [uploading, setUploading] = useState({ wsib: false, license: false, badge: false, liability: false });
  const wsibInputRef = useRef(null);
  const licenseInputRef = useRef(null);
  const liabilityInputRef = useRef(null);

  const { data: allSubcontractors = [] } = useQuery({
    queryKey: ['subcontractors'],
    queryFn: () => base44.entities.Subcontractor.list('name', 500),
    enabled: open,
  });

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleFileUpload = async (file, type) => {
    if (!file) return;
    const isWSIB = type === 'wsib';
    const isLicense = type === 'license';
    const isLiability = type === 'liability';
    setUploading(prev => ({ ...prev, [type]: true }));
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      if (isWSIB) {
        setForm(f => ({ ...f, wsib_document_url: file_url, wsib_document_name: file.name }));
      } else if (isLicense) {
        setForm(f => ({ ...f, license_document_url: file_url, license_document_name: file.name }));
      } else if (isLiability) {
        setForm(f => ({ ...f, liability_insurance_document_url: file_url, liability_insurance_document_name: file.name }));
      }
      toast.success((isWSIB ? 'WSIB' : isLicense ? 'Business license' : isLiability ? 'Liability insurance' : 'Document') + ' uploaded');
    } catch (error) {
      toast.error('Failed to upload document');
    } finally {
      setUploading(prev => ({ ...prev, [type]: false }));
    }
  };

  const handleRemoveDocument = (type) => {
    if (type === 'wsib') {
      setForm(f => ({ ...f, wsib_document_url: '', wsib_document_name: '' }));
      if (wsibInputRef.current) wsibInputRef.current.value = '';
    } else if (type === 'license') {
      setForm(f => ({ ...f, license_document_url: '', license_document_name: '' }));
      if (licenseInputRef.current) licenseInputRef.current.value = '';
    } else if (type === 'liability') {
      setForm(f => ({ ...f, liability_insurance_document_url: '', liability_insurance_document_name: '' }));
      if (liabilityInputRef.current) liabilityInputRef.current.value = '';
    }
  };

  const handleAddBadge = () => {
    setForm(f => ({
      ...f,
      home_depot_badges: [...f.home_depot_badges, { installer_name: '', badge_number: '', expiry_date: '', document_url: '', document_name: '' }]
    }));
  };

  const handleUpdateBadge = (index, field, value) => {
    const updated = [...form.home_depot_badges];
    updated[index] = { ...updated[index], [field]: value };
    setForm(f => ({ ...f, home_depot_badges: updated }));
  };

  const handleRemoveBadge = (index) => {
    setForm(f => ({ ...f, home_depot_badges: f.home_depot_badges.filter((_, i) => i !== index) }));
  };

  const handleAddContact = () => {
    setForm(f => ({ ...f, contacts: [...(f.contacts || []), { name: '', email: '', phone: '' }] }));
  };
  const handleUpdateContact = (index, field, value) => {
    const updated = [...(form.contacts || [])];
    updated[index] = { ...updated[index], [field]: value };
    setForm(f => ({ ...f, contacts: updated }));
  };
  const handleRemoveContact = (index) => {
    setForm(f => ({ ...f, contacts: (f.contacts || []).filter((_, i) => i !== index) }));
  };

  const handleUploadBadgeDocument = async (index, file) => {
    if (!file) return;
    setUploading(prev => ({ ...prev, badge: true }));
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      handleUpdateBadge(index, 'document_url', file_url);
      handleUpdateBadge(index, 'document_name', file.name);
      toast.success('Badge document uploaded');
    } catch (error) {
      toast.error('Failed to upload badge document');
    } finally {
      setUploading(prev => ({ ...prev, badge: false }));
    }
  };

  useEffect(() => {
    if (open) {
      setForm(subcontractor ? {
        name: subcontractor.name || '',
        trade: subcontractor.trade || '',
        contact_person: subcontractor.contact_person || '',
        email: subcontractor.email || '',
        phone: subcontractor.phone || '',
        address: subcontractor.address || '',
        region: subcontractor.region || '',
        notes: subcontractor.notes || '',
        liability_insurance_expiry: subcontractor.liability_insurance_expiry || '',
        wsib_expiry: subcontractor.wsib_expiry || '',
        compliance_status: subcontractor.compliance_status || 'Pending',
        parent_subcontractor_id: subcontractor.parent_subcontractor_id || '',
        license_number: subcontractor.license_number || '',
        hst_number: subcontractor.hst_number || '',
        wsib_document_url: subcontractor.wsib_document_url || '',
        wsib_document_name: subcontractor.wsib_document_name || '',
        license_document_url: subcontractor.license_document_url || '',
        license_document_name: subcontractor.license_document_name || '',
        liability_insurance_document_url: subcontractor.liability_insurance_document_url || '',
        liability_insurance_document_name: subcontractor.liability_insurance_document_name || '',
        home_depot_badges: subcontractor.home_depot_badges || [],
        contacts: subcontractor.contacts || [],
      } : EMPTY);
    }
  }, [open, subcontractor]);

  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{subcontractor ? 'Edit Subcontractor' : 'Add Subcontractor'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Company Name *</Label>
            <Input value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. ABC Plumbing Inc." />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Parent Company (optional)</Label>
            <Select value={form.parent_subcontractor_id || 'none'} onValueChange={v => set('parent_subcontractor_id', v === 'none' ? '' : v)}>
              <SelectTrigger><SelectValue placeholder="No parent (top-level)" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— No parent (top-level) —</SelectItem>
                {allSubcontractors.filter(s => s.id !== subcontractor?.id).filter(s => !s.parent_subcontractor_id).map(s => (
                  <SelectItem key={s.id} value={s.id}>{s.name}{s.trade ? ` · ${s.trade}` : ''}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Trade</Label>
              <Select value={form.trade} onValueChange={v => set('trade', v)}>
                <SelectTrigger><SelectValue placeholder="Select trade" /></SelectTrigger>
                <SelectContent>{SUBCONTRACTOR_TRADES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Region</Label>
              <Input value={form.region} onChange={e => set('region', e.target.value)} placeholder="e.g. Ontario" />
            </div>
          </div>
          <div className="pt-1 border-t">
            <div className="flex items-center justify-between mb-2">
              <Label className="text-xs font-semibold text-muted-foreground">Contacts</Label>
              <Button type="button" variant="outline" size="sm" onClick={handleAddContact} className="h-7 text-xs gap-1">
                <Plus className="w-3 h-3" /> Add Contact
              </Button>
            </div>
            {(form.contacts || []).length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No contacts added yet. Click "Add Contact" to add one.</p>
            ) : (
              <div className="space-y-2">
                {(form.contacts || []).map((contact, idx) => (
                  <div key={idx} className="p-3 border rounded-lg bg-muted/30">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-medium text-muted-foreground">Contact {idx + 1}</p>
                      <button type="button" onClick={() => handleRemoveContact(idx)} className="text-destructive hover:text-destructive/80"><X className="w-3.5 h-3.5" /></button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="col-span-2">
                        <Label className="text-xs text-muted-foreground mb-1 block">Name</Label>
                        <Input value={contact.name} onChange={e => handleUpdateContact(idx, 'name', e.target.value)} placeholder="John Smith" className="text-xs" />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground mb-1 block">Email</Label>
                        <Input type="email" value={contact.email} onChange={e => handleUpdateContact(idx, 'email', e.target.value)} placeholder="john@company.com" className="text-xs" />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground mb-1 block">Phone</Label>
                        <Input value={contact.phone} onChange={e => handleUpdateContact(idx, 'phone', e.target.value)} placeholder="(416) 555-0000" className="text-xs" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Address</Label>
            <Input value={form.address} onChange={e => set('address', e.target.value)} placeholder="123 Main St, City, ON" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Notes</Label>
            <Textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2} placeholder="Additional notes..." />
          </div>

        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onSave(form)} disabled={isSaving || !form.name.trim()}>
            {subcontractor ? 'Save Changes' : 'Add Subcontractor'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}