import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const TRADES = ['Plumbing', 'Electrical', 'HVAC', 'General', 'Tile', 'Carpentry', 'Multiple'];
const EMPTY = { name: '', trade: '', contact_person: '', email: '', phone: '', address: '', region: '', notes: '' };

export default function SubcontractorFormDialog({ open, onClose, onSave, subcontractor, isSaving }) {
  const [form, setForm] = useState(EMPTY);

  useEffect(() => {
    if (open) {
      setForm(subcontractor
        ? { name: subcontractor.name || '', trade: subcontractor.trade || '', contact_person: subcontractor.contact_person || '', email: subcontractor.email || '', phone: subcontractor.phone || '', address: subcontractor.address || '', region: subcontractor.region || '', notes: subcontractor.notes || '' }
        : EMPTY
      );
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