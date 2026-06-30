import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Paperclip, X, Upload, Plus } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

const SUBCONTRACTOR_TRADES = ['Carpentry', 'Countertops', 'Electrical', 'Glass', 'HVAC', 'Labour', 'Multiple', 'Painting', 'Plumbing', 'Remediation', 'Tile'];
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
      home_depot_badges: [...f.home_depot_badges, { installer_first_name: '', installer_last_name: '', badge_number: '', expiry_date: '', document_url: '', document_name: '' }]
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
        home_depot_badges: (subcontractor.home_depot_badges || []).map(badge => ({
          ...badge,
          installer_first_name: badge.installer_first_name || (badge.installer_name || '').split(' ')[0] || '',
          installer_last_name: badge.installer_last_name || (badge.installer_name || '').split(' ').slice(1).join(' ') || '',
        })),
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

          <div className="pt-1 border-t space-y-3">
            <p className="text-xs font-semibold text-muted-foreground">Compliance</p>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Compliance Status</Label>
              <Select value={form.compliance_status} onValueChange={v => set('compliance_status', v)}>
                <SelectTrigger><SelectValue placeholder="Select status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Active">Active</SelectItem>
                  <SelectItem value="Pending">Pending</SelectItem>
                  <SelectItem value="Expired">Expired</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-3">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Liability Insurance Expiry</Label>
                <Input type="date" value={form.liability_insurance_expiry} onChange={e => set('liability_insurance_expiry', e.target.value)} />
                <div className="mt-1.5">
                  <Input
                    ref={liabilityInputRef}
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={e => handleFileUpload(e.target.files[0], 'liability')}
                    disabled={uploading.liability}
                    className="text-xs"
                    placeholder="Upload liability document"
                  />
                  {form.liability_insurance_document_name && (
                    <div className="flex items-center gap-2 mt-1 text-xs bg-emerald-50 border border-emerald-200 rounded px-2 py-1">
                      <Paperclip className="w-3 h-3 text-emerald-600" />
                      <span className="text-emerald-700 truncate flex-1">{form.liability_insurance_document_name}</span>
                      {form.liability_insurance_document_url && <a href={form.liability_insurance_document_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">View</a>}
                      <button onClick={() => handleRemoveDocument('liability')} className="text-destructive hover:text-destructive/80"><X className="w-3 h-3" /></button>
                    </div>
                  )}
                </div>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">WSIB/WCB Expiry</Label>
                <Input type="date" value={form.wsib_expiry} onChange={e => set('wsib_expiry', e.target.value)} />
                <div className="mt-1.5">
                  <Input
                    ref={wsibInputRef}
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={e => handleFileUpload(e.target.files[0], 'wsib')}
                    disabled={uploading.wsib}
                    className="text-xs"
                  />
                  {form.wsib_document_name && (
                    <div className="flex items-center gap-2 mt-1 text-xs bg-emerald-50 border border-emerald-200 rounded px-2 py-1">
                      <Paperclip className="w-3 h-3 text-emerald-600" />
                      <span className="text-emerald-700 truncate flex-1">{form.wsib_document_name}</span>
                      {form.wsib_document_url && <a href={form.wsib_document_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">View</a>}
                      <button onClick={() => handleRemoveDocument('wsib')} className="text-destructive hover:text-destructive/80"><X className="w-3 h-3" /></button>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">License Number</Label>
                <Input value={form.license_number} onChange={e => set('license_number', e.target.value)} placeholder="e.g. LIC-12345" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">HST Number</Label>
                <Input value={form.hst_number} onChange={e => set('hst_number', e.target.value)} placeholder="e.g. 123456789RT0001" />
              </div>
            </div>

            <div className="pt-3 border-t">
              <div className="flex items-center justify-between mb-2">
                <Label className="text-xs font-semibold text-muted-foreground">Home Depot Badges</Label>
                <Button type="button" variant="outline" size="sm" onClick={handleAddBadge} className="h-7 text-xs gap-1">
                  <Plus className="w-3 h-3" /> Add Badge
                </Button>
              </div>
              {form.home_depot_badges && form.home_depot_badges.length > 0 ? (
                <div className="space-y-2">
                  {form.home_depot_badges.map((badge, idx) => (
                    <div key={idx} className="p-3 border rounded-lg bg-muted/30 space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-medium">Badge #{idx + 1}</p>
                        <button onClick={() => handleRemoveBadge(idx)} className="text-destructive hover:text-destructive/80"><X className="w-3.5 h-3.5" /></button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label className="text-xs text-muted-foreground mb-1 block">First Name</Label>
                        <Input value={badge.installer_first_name} onChange={e => handleUpdateBadge(idx, 'installer_first_name', e.target.value)} placeholder="John" className="text-xs" />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground mb-1 block">Last Name</Label>
                        <Input value={badge.installer_last_name} onChange={e => handleUpdateBadge(idx, 'installer_last_name', e.target.value)} placeholder="Doe" className="text-xs" />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground mb-1 block">Entuitive ID</Label>
                          <Input value={badge.badge_number} onChange={e => handleUpdateBadge(idx, 'badge_number', e.target.value)} placeholder="ENT-12345" className="text-xs" />
                        </div>
                        <div>
                          <Label className="text-xs text-muted-foreground mb-1 block">Expiry Date</Label>
                          <Input type="date" value={badge.expiry_date} onChange={e => handleUpdateBadge(idx, 'expiry_date', e.target.value)} className="text-xs" />
                        </div>
                        <div>
                          <Label className="text-xs text-muted-foreground mb-1 block">Print Status</Label>
                          <Select value={badge.print_status || 'none'} onValueChange={v => handleUpdateBadge(idx, 'print_status', v === 'none' ? '' : v)}>
                            <SelectTrigger className="text-xs h-8"><SelectValue placeholder="Select status" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">— Not set —</SelectItem>
                              <SelectItem value="Pending">Pending</SelectItem>
                              <SelectItem value="Printed">Printed</SelectItem>
                              <SelectItem value="Reprint Required">Reprint Required</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="col-span-2">
                          <Label className="text-xs text-muted-foreground mb-1 block">Badge Document</Label>
                          <Input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={e => handleUploadBadgeDocument(idx, e.target.files[0])} disabled={uploading.badge} className="text-xs" />
                        </div>
                      </div>
                      {badge.document_name && (
                        <div className="flex items-center gap-2 text-xs bg-emerald-50 border border-emerald-200 rounded px-2 py-1">
                          <Paperclip className="w-3 h-3 text-emerald-600" />
                          <span className="text-emerald-700 truncate flex-1">{badge.document_name}</span>
                          {badge.document_url && <a href={badge.document_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">View</a>}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground italic">No badges added yet. Click "Add Badge" to add multiple Home Depot badges.</p>
              )}
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => {
            const badgesWithCombinedName = form.home_depot_badges.map(badge => ({
              ...badge,
              installer_name: `${badge.installer_first_name?.trim() || ''} ${badge.installer_last_name?.trim() || ''}`.trim(),
            }));
            onSave({ ...form, home_depot_badges: badgesWithCombinedName });
          }} disabled={isSaving || !form.name.trim()}>
            {subcontractor ? 'Save Changes' : 'Add Subcontractor'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}