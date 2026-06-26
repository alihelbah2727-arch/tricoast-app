import React, { useState, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Paperclip, X, Upload } from 'lucide-react';

import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

const SUBCONTRACTOR_TRADES = ['General Contractor', 'Plumbing', 'Electrical', 'HVAC'];
const EMPTY = {
  name: '', trade: '', contact_person: '', email: '', phone: '', address: '', region: '', notes: '',
  compliance_status: 'Pending', parent_subcontractor_id: '',
  liability_insurance_expiry: '', wsib_expiry: '', license_number: '', hst_number: '',
  home_depot_badge_expiry: '', home_depot_badge_document_url: '', home_depot_badge_document_name: '',
};

export default function SubcontractorFormDialog({ open, onClose, onSave, subcontractor, isSaving }) {
  const [form, setForm] = useState(EMPTY);
  const [uploading, setUploading] = useState({ wsib: false, license: false, home_depot_badge: false });
  const wsibInputRef = useRef(null);
  const licenseInputRef = useRef(null);
  const homeDepotBadgeInputRef = useRef(null);

  const { data: allSubcontractors = [] } = useQuery({
    queryKey: ['subcontractors'],
    queryFn: () => base44.entities.Subcontractor.list('name', 500),
    enabled: open,
  });

  const handleFileUpload = async (file, type) => {
    if (!file) return;
    
    const isWSIB = type === 'wsib';
    const isLicense = type === 'license';
    const isHomeDepotBadge = type === 'home_depot_badge';
    setUploading(prev => ({ ...prev, [type]: true }));
    
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setForm(f => ({
        ...f,
        [isWSIB ? 'wsib_document_url' : isLicense ? 'license_document_url' : 'home_depot_badge_document_url']: file_url,
        [isWSIB ? 'wsib_document_name' : isLicense ? 'license_document_name' : 'home_depot_badge_document_name']: file.name,
      }));
      toast.success(`${isWSIB ? 'WSIB' : isLicense ? 'Business license' : 'Home Depot badge'} document uploaded`);
    } catch (error) {
      toast.error(`Failed to upload ${isWSIB ? 'WSIB' : isLicense ? 'license' : 'Home Depot badge'} document`);
    } finally {
      setUploading(prev => ({ ...prev, [type]: false }));
    }
  };

  const handleRemoveDocument = (type) => {
    const isWSIB = type === 'wsib';
    const isLicense = type === 'license';
    const isHomeDepotBadge = type === 'home_depot_badge';
    setForm(f => ({
      ...f,
      [isWSIB ? 'wsib_document_url' : isLicense ? 'license_document_url' : 'home_depot_badge_document_url']: '',
      [isWSIB ? 'wsib_document_name' : isLicense ? 'license_document_name' : 'home_depot_badge_document_name']: '',
    }));
    if (isWSIB && wsibInputRef.current) wsibInputRef.current.value = '';
    if (!isWSIB && !isHomeDepotBadge && licenseInputRef.current) licenseInputRef.current.value = '';
    if (isHomeDepotBadge && homeDepotBadgeInputRef.current) homeDepotBadgeInputRef.current.value = '';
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
        home_depot_badge_expiry: subcontractor.home_depot_badge_expiry || '',
        home_depot_badge_document_url: subcontractor.home_depot_badge_document_url || '',
        home_depot_badge_document_name: subcontractor.home_depot_badge_document_name || '',
      } : EMPTY);
    }
  }, [open, subcontractor]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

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
            <Select
              value={form.parent_subcontractor_id || 'none'}
              onValueChange={v => set('parent_subcontractor_id', v === 'none' ? '' : v)}
            >
              <SelectTrigger><SelectValue placeholder="No parent (top-level)" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— No parent (top-level) —</SelectItem>
                {allSubcontractors
                  .filter(s => s.id !== subcontractor?.id)
                  .filter(s => !s.parent_subcontractor_id) // only top-level companies as parents
                  .map(s => <SelectItem key={s.id} value={s.id}>{s.name}{s.trade ? ` · ${s.trade}` : ''}</SelectItem>)
                }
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
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Contact Person</Label>
            <Input value={form.contact_person} onChange={e => set('contact_person', e.target.value)} placeholder="John Smith" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Email</Label>
              <Input type="email" value={form.email} onChange={e => set('email', e.target.value)} placeholder="info@company.com" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Phone</Label>
              <Input value={form.phone} onChange={e => set('phone', e.target.value)} placeholder="(416) 555-0000" />
            </div>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Address</Label>
            <Input value={form.address} onChange={e => set('address', e.target.value)} placeholder="123 Main St, City, ON" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Notes</Label>
            <Textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2} placeholder="Additional notes..." />
          </div>

          {/* Compliance */}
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
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Liability Insurance Expiry</Label>
                <Input type="date" value={form.liability_insurance_expiry} onChange={e => set('liability_insurance_expiry', e.target.value)} />
                <div className="mt-2">
                  <Label className="text-xs text-muted-foreground mb-1 block">Liability Insurance Document</Label>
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
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">WSIB/WCB Expiry</Label>
                <Input type="date" value={form.wsib_expiry} onChange={e => set('wsib_expiry', e.target.value)} />
                <div className="mt-2">
                  <Label className="text-xs text-muted-foreground mb-1 block">WSIB Document</Label>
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
                <Label className="text-xs text-muted-foreground mb-1.5 block">License Number</Label>
                <Input value={form.license_number} onChange={e => set('license_number', e.target.value)} placeholder="e.g. LIC-12345" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">HST Number</Label>
                <Input value={form.hst_number} onChange={e => set('hst_number', e.target.value)} placeholder="e.g. 123456789RT0001" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Home Depot Badge Expiry</Label>
                <Input type="date" value={form.home_depot_badge_expiry} onChange={e => set('home_depot_badge_expiry', e.target.value)} />
                <div className="mt-2">
                  <Label className="text-xs text-muted-foreground mb-1 block">Home Depot Badge Document</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      ref={homeDepotBadgeInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={e => handleFileUpload(e.target.files[0], 'home_depot_badge')}
                      disabled={uploading.home_depot_badge}
                      className="text-xs"
                    />
                    {uploading.home_depot_badge && <Button variant="ghost" size="icon" className="h-8 w-8"><Upload className="w-4 h-4 animate-spin" /></Button>}
                  </div>
                  {form.home_depot_badge_document_name && (
                    <div className="flex items-center gap-2 mt-1.5 text-xs bg-emerald-50 border border-emerald-200 rounded px-2 py-1">
                      <Paperclip className="w-3 h-3 text-emerald-600" />
                      <span className="text-emerald-700 truncate flex-1">{form.home_depot_badge_document_name}</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-red-600 hover:text-red-700 hover:bg-red-100"
                        onClick={() => handleRemoveDocument('home_depot_badge')}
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