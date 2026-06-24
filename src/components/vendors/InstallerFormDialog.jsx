import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2 } from 'lucide-react';

const INSTALLER_TRADES = ['Carpentry', 'Countertops', 'Glass', 'Labour', 'Multiple', 'Painting', 'Remediation', 'Tile'];
const EMPTY = { name: '', trade: '', email: '', phone: '', notes: '', capacity: 5 };

export default function InstallerFormDialog({ open, onClose, onSave, installer, vendorName, isSaving }) {
  const [form, setForm] = useState(EMPTY);

  useEffect(() => {
    if (installer) setForm({ name: installer.name || '', trade: installer.trade || '', email: installer.email || '', phone: installer.phone || '', notes: installer.notes || '', capacity: installer.capacity ?? 5 });
    else setForm(EMPTY);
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