import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Paperclip, X, Upload, Plus } from 'lucide-react';
import DateInput from '@/components/ui/DateInput';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

const INSTALLER_TRADES = ['Carpentry', 'Countertops', 'Glass', 'Labour', 'Multiple', 'Painting', 'Remediation', 'Tile'];
const EMPTY = { first_name: '', last_name: '', trade: '', email: '', phone: '', notes: '', capacity: 5, home_depot_badges: [] };

export default function InstallerFormDialog({ open, onClose, onSave, installer, vendorName, isSaving }) {
  const [form, setForm] = useState(EMPTY);
  const [uploading, setUploading] = useState({ badge: false });

  useEffect(() => {
    if (installer) {
      const nameParts = (installer.name || '').split(' ');
      const first_name = nameParts[0] || '';
      const last_name = nameParts.slice(1).join(' ') || '';
      setForm({ 
        first_name,
        last_name,
        trade: installer.trade || '', 
        email: installer.email || '', 
        phone: installer.phone || '', 
        notes: installer.notes || '', 
        capacity: installer.capacity ?? 5,
        home_depot_badges: installer.home_depot_badges || [],
      });
    }
    else setForm(EMPTY);
  }, [installer, open]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleAddBadge = () => {
    setForm(f => ({
      ...f,
      home_depot_badges: [...f.home_depot_badges, { badge_number: '', expiry_date: '', print_status: '', document_url: '', document_name: '' }]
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

  const handleRemoveBadgeDocument = (index) => {
    handleUpdateBadge(index, 'document_url', '');
    handleUpdateBadge(index, 'document_name', '');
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

  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{installer ? 'Edit Installer' : `Add Installer`}{vendorName ? ` — ${vendorName}` : ''}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">First Name <span className="text-destructive">*</span></Label>
              <Input value={form.first_name} onChange={e => set('first_name', e.target.value)} placeholder="John" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Last Name <span className="text-destructive">*</span></Label>
              <Input value={form.last_name} onChange={e => set('last_name', e.target.value)} placeholder="Smith" />
            </div>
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

          <div className="pt-2 border-t">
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
                        <Label className="text-xs text-muted-foreground mb-1 block">Installer Name</Label>
                        <Input value={badge.installer_name || ''} onChange={e => handleUpdateBadge(idx, 'installer_name', e.target.value)} placeholder="John Doe" className="text-xs" />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground mb-1 block">Entuitive ID</Label>
                        <Input value={badge.badge_number} onChange={e => handleUpdateBadge(idx, 'badge_number', e.target.value)} placeholder="ENT-12345" className="text-xs" />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground mb-1 block">Expiry Date</Label>
                        <DateInput value={badge.expiry_date} onChange={v => handleUpdateBadge(idx, 'expiry_date', v)} className="text-xs" />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground mb-1 block">Print Status (optional)</Label>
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
                        {badge.document_name && (
                          <div className="flex items-center gap-2 mt-1.5 text-xs bg-emerald-50 border border-emerald-200 rounded px-2 py-1">
                            <Paperclip className="w-3 h-3 text-emerald-600" />
                            <span className="text-emerald-700 truncate flex-1">{badge.document_name}</span>
                            {badge.document_url && <a href={badge.document_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">View</a>}
                            <button onClick={() => handleRemoveBadgeDocument(idx)} className="text-destructive hover:text-destructive/80"><X className="w-3 h-3" /></button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">No badges added yet. Click "Add Badge" to add multiple Home Depot badges.</p>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onSave({ ...form, name: `${form.first_name} ${form.last_name}`.trim() })} disabled={isSaving || !form.first_name.trim() || !form.last_name.trim()} className="gap-2">
            {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
            {installer ? 'Save Changes' : 'Add Installer'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}