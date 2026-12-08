import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { roleOptions } from '@/lib/sopRegistry';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectValue, SelectTrigger } from '@/components/ui/select';

export default function SopAssignDialog({ module, record, open, onClose, onSaved }) {
  const { user } = useAuth();
  const [role, setRole] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setRole(record?.role || module?.defaultRole || 'user');
    setNotes(record?.notes || '');
  }, [open, record, module]);

  const save = async () => {
    if (!module || !role) return;
    setSaving(true);
    try {
      const payload = {
        sop_key: module.key,
        title: module.title,
        category: module.category,
        role,
        notes,
        updated_by_email: user?.email || '',
        updated_by_name: user?.full_name || '',
        updated_at: new Date().toISOString(),
      };
      if (record) await base44.entities.SopLibraryEntry.update(record.id, payload);
      else await base44.entities.SopLibraryEntry.create(payload);
      toast.success('SOP saved');
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{record ? 'Change SOP role' : 'Publish SOP'}</DialogTitle>
          <DialogDescription>{module?.title}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Visible to role</Label>
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger><SelectValue placeholder="Select a role" /></SelectTrigger>
              <SelectContent>
                {roleOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Only users signed in with this exact role will see this SOP.
            </p>
          </div>
          <div className="space-y-2">
            <Label>Note for staff (optional)</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="What this procedure covers" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}