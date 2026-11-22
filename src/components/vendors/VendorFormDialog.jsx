import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2 } from 'lucide-react';

const TRADES = ['Plumbing', 'Electrical', 'HVAC', 'General', 'Tile', 'Carpentry', 'Multiple'];
const EMPTY = { name: '', trade: '', contact_person: '', email: '', phone: '', address: '', region: '', notes: '' };

export default function VendorFormDialog({ open, onClose, onSave, vendor, isSaving }) {
  const [form, setForm] = useState(EMPTY);

  useEffect(() => {
    if (vendor) setForm({ name: vendor.name || '', trade: vendor.trade || '', contact_person: vendor.contact_person || '', email: vendor.email || '', phone: vendor.phone || '', address: vendor.address || '', region: vendor.region || '', notes: vendor.notes || '' });
    else setForm(EMPTY);
  }, [vendor, open]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{vendor ? 'Edit Vendor Company' : 'Add Vendor Company'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Company Name <span className="text-destructive">*</span></Label>
            <Input value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. ABC Plumbing Inc." />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Primary Trade</Label>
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
              <Input type="email" value={form.email} onChange={e => set('email', e.target.value)} placeholder="info@vendor.com" />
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
            <Textarea value={form.notes} onChange={e => set('notes', e.target.value)} rows={2} placeholder="Any additional notes..." />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onSave(form)} disabled={isSaving || !form.name.trim()} className="gap-2">
            {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
            {vendor ? 'Save Changes' : 'Add Vendor'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}