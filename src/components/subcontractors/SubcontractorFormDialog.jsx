import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

const TRADES = ['Carpentry', 'Countertops', 'Electrical', 'Glass', 'HVAC', 'Labour', 'Multiple', 'Painting', 'Plumbing', 'Remediation', 'Tile'];
const EMPTY = {
  name: '', trade: '', contact_person: '', email: '', phone: '', address: '', region: '', notes: '',
  compliance_status: 'Pending', parent_subcontractor_id: '',
        installer_name: '', installer_email: '', installer_phone: '', installer_trade: '',
  liability_insurance_expiry: '', wsib_expiry: '', license_number: '', hst_number: '',
};

export default function SubcontractorFormDialog({ open, onClose, onSave, subcontractor, isSaving }) {
  const [form, setForm] = useState(EMPTY);

  const { data: allSubcontractors = [] } = useQuery({
    queryKey: ['subcontractors'],
    queryFn: () => base44.entities.Subcontractor.list('name', 500),
    enabled: open,
  });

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
        installer_name: subcontractor.installer_name || '',
        installer_email: subcontractor.installer_email || '',
        installer_phone: subcontractor.installer_phone || '',
        installer_trade: subcontractor.installer_trade || '',
        liability_insurance_expiry: subcontractor.liability_insurance_expiry || '',
        wsib_expiry: subcontractor.wsib_expiry || '',
        compliance_status: subcontractor.compliance_status || 'Pending',
        parent_subcontractor_id: subcontractor.parent_subcontractor_id || '',
        license_number: subcontractor.license_number || '',
        hst_number: subcontractor.hst_number || '',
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
                <SelectContent>{TRADES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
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
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">WSIB/WCB Expiry</Label>
                <Input type="date" value={form.wsib_expiry} onChange={e => set('wsib_expiry', e.target.value)} />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">License Number</Label>
                <Input value={form.license_number} onChange={e => set('license_number', e.target.value)} placeholder="e.g. LIC-12345" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">HST Number</Label>
                <Input value={form.hst_number} onChange={e => set('hst_number', e.target.value)} placeholder="e.g. 123456789RT0001" />
              </div>
            </div>
          </div>

          {/* Primary Installer */}
          <div className="pt-1 border-t space-y-3">
            <p className="text-xs font-semibold text-muted-foreground">Primary Installer (Lead Technician)</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Full Name</Label>
                <Input value={form.installer_name} onChange={e => set('installer_name', e.target.value)} placeholder="e.g. John Smith" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Trade Specialty</Label>
                <Select value={form.installer_trade} onValueChange={v => set('installer_trade', v)}>
                  <SelectTrigger><SelectValue placeholder="Select trade" /></SelectTrigger>
                  <SelectContent>{TRADES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Email</Label>
                <Input type="email" value={form.installer_email} onChange={e => set('installer_email', e.target.value)} placeholder="installer@email.com" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Phone</Label>
                <Input value={form.installer_phone} onChange={e => set('installer_phone', e.target.value)} placeholder="(416) 555-0000" />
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