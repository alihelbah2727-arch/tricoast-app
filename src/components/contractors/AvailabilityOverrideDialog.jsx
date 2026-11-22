import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { CheckCircle2, Clock, AlertCircle, X } from 'lucide-react';
import { toast } from 'sonner';

const STATUS_OPTIONS = [
  { value: 'available', label: 'Available', icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-300', active: 'ring-2 ring-emerald-500' },
  { value: 'limited', label: 'Limited', icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50 border-amber-300', active: 'ring-2 ring-amber-500' },
  { value: 'full', label: 'Fully Booked', icon: AlertCircle, color: 'text-red-600', bg: 'bg-red-50 border-red-300', active: 'ring-2 ring-red-500' },
];

export default function AvailabilityOverrideDialog({ open, onClose, subcontractor, installerName, currentOverride, onSaved }) {
  const existing = currentOverride || {};
  const [status, setStatus] = useState(existing.status || 'available');
  const [reason, setReason] = useState(existing.reason || '');
  const [expiresAt, setExpiresAt] = useState(existing.expires_at || '');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    const overrides = { ...(subcontractor.availability_overrides || {}) };
    overrides[installerName] = { status, reason, expires_at: expiresAt || null };
    await base44.entities.Subcontractor.update(subcontractor.id, { availability_overrides: overrides });
    setSaving(false);
    toast.success(`Availability override saved for ${installerName}`);
    onSaved();
    onClose();
  };

  const handleClear = async () => {
    setSaving(true);
    const overrides = { ...(subcontractor.availability_overrides || {}) };
    delete overrides[installerName];
    await base44.entities.Subcontractor.update(subcontractor.id, { availability_overrides: overrides });
    setSaving(false);
    toast.success('Override cleared — availability is now auto-calculated');
    onSaved();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Set Availability — {installerName}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label>Availability Status</Label>
            <div className="grid grid-cols-3 gap-2">
              {STATUS_OPTIONS.map(opt => {
                const Icon = opt.icon;
                const isSelected = status === opt.value;
                return (
                  <button
                    key={opt.value}
                    onClick={() => setStatus(opt.value)}
                    className={`flex flex-col items-center gap-1.5 p-3 rounded-lg border text-xs font-medium transition-all ${opt.bg} ${opt.color} ${isSelected ? opt.active : 'opacity-60 hover:opacity-100'}`}
                  >
                    <Icon className="w-5 h-5" />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Reason <span className="text-muted-foreground font-normal">(optional)</span></Label>
            <Input
              placeholder="e.g. On vacation, sick leave..."
              value={reason}
              onChange={e => setReason(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Expires On <span className="text-muted-foreground font-normal">(optional)</span></Label>
            <Input
              type="date"
              value={expiresAt}
              onChange={e => setExpiresAt(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">After this date, availability reverts to auto-calculated.</p>
          </div>
        </div>

        <DialogFooter className="gap-2">
          {existing.status && (
            <Button variant="outline" size="sm" onClick={handleClear} disabled={saving} className="mr-auto text-muted-foreground">
              <X className="w-3.5 h-3.5 mr-1" /> Clear Override
            </Button>
          )}
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}