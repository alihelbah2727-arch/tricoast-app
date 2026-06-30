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
const EMPTY = { first_name: '', last_name: '', trade: '', email: '', phone: '', notes: '', capacity: 5, home_depot_badge_expiry: '', home_depot_badge_print_status: '', home_depot_badge_document_url: '', home_depot_badge_document_name: '' };

export default function InstallerFormDialog({ open, onClose, onSave, installer, vendorName, isSaving }) {
  const [form, setForm] = useState(EMPTY);
  const [uploading, setUploading] = useState({ home_depot_badge: false });
  const homeDepotBadgeInputRef = useRef(null);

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
        home_depot_badge_expiry: installer.home_depot_badge_expiry || '',
        home_depot_badge_print_status: installer.home_depot_badge_print_status || '',
        home_depot_badge_document_url: installer.home_depot_badge_document_url || '',
        home_depot_badge_document_name: installer.home_depot_badge_document_name || '',
      });
    }
    else setForm(EMPTY);
  }, [installer, open]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleHomeDepotBadgeUpload = async (file) => {
    if (!file) return;
    setUploading(prev => ({ ...prev, home_depot_badge: true }));
    
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setForm(f => ({
        ...f,
        home_depot_badge_document_url: file_url,
        home_depot_badge_document_name: file.name,
      }));
      toast.success('Home Depot badge document uploaded');
    } catch (error) {
      toast.error('Failed to upload Home Depot badge document');
    } finally {
      setUploading(prev => ({ ...prev, home_depot_badge: false }));
    }
  };

  const handleRemoveHomeDepotBadge = () => {
    setForm(f => ({
      ...f,
      home_depot_badge_document_url: '',
      home_depot_badge_document_name: '',
    }));
    if (homeDepotBadgeInputRef.current) homeDepotBadgeInputRef.current.value = '';
  };

  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{installer ? 'Edit Installer' : `Add Installer`}{vendorName ? ` — ${vendorName}` : ''}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">First Name <span className="text-destructive">*</span></Label>
              <Input value={form.first_name} onChange={e => set('first_name', e.target.value)} placeholder="Jane" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Last Name <span className="text-destructive">*</span></Label>
              <Input value={form.last_name} onChange={e => set('last_name', e.target.value)} placeholder="Doe" />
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
          <div>
            <div className="grid grid-cols-2 gap-3 mb-2">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Home Depot Badge Expiry</Label>
                <Input type="date" value={form.home_depot_badge_expiry} onChange={e => set('home_depot_badge_expiry', e.target.value)} />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Badge Print Status</Label>
                <Select value={form.home_depot_badge_print_status || 'none'} onValueChange={v => set('home_depot_badge_print_status', v === 'none' ? '' : v)}>
                  <SelectTrigger><SelectValue placeholder="Select status" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">— Not set —</SelectItem>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="Printed">Printed</SelectItem>
                    <SelectItem value="Reprint Required">Reprint Required</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="mt-2">
              <Label className="text-xs text-muted-foreground mb-1 block">Home Depot Badge Document</Label>
              <div className="flex items-center gap-2">
                <Input
                  ref={homeDepotBadgeInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={e => handleHomeDepotBadgeUpload(e.target.files[0])}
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
                    onClick={handleRemoveHomeDepotBadge}
                  >
                    <X className="w-3 h-3" />
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => {
            const combinedName = `${form.first_name.trim()} ${form.last_name.trim()}`.trim();
            onSave({ ...form, name: combinedName });
          }} disabled={isSaving || !form.first_name.trim() || !form.last_name.trim()} className="gap-2">
            {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
            {installer ? 'Save Changes' : 'Add Installer'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}