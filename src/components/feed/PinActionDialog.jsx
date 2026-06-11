import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Pin } from 'lucide-react';

const ALL_ROLES = [
  { value: 'admin', label: 'Admin' },
  { value: 'sales_manager', label: 'Sales Manager' },
  { value: 'finance', label: 'Finance' },
  { value: 'scheduling', label: 'Scheduling' },
  { value: 'po_orderer', label: 'PO Orderer' },
  { value: 'user', label: 'Sales Rep' },
];

export default function PinActionDialog({ open, onOpenChange, item, onPin }) {
  const [selectedRoles, setSelectedRoles] = useState([]);

  const toggleRole = (val) => {
    setSelectedRoles(prev =>
      prev.includes(val) ? prev.filter(r => r !== val) : [...prev, val]
    );
  };

  const handlePin = () => {
    onPin(item, selectedRoles);
    setSelectedRoles([]);
    onOpenChange(false);
  };

  if (!item) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pin className="w-4 h-4 text-primary" />
            Pin Action Item
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <p className="text-sm text-muted-foreground">
            Pin <span className="font-medium text-foreground">"{item.quote?.customer_name}"</span> to the top of the feed for selected roles.
          </p>
          <div className="space-y-2">
            <Label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Visible to roles</Label>
            {ALL_ROLES.map(r => (
              <div key={r.value} className="flex items-center gap-2">
                <Checkbox
                  id={`role-${r.value}`}
                  checked={selectedRoles.includes(r.value)}
                  onCheckedChange={() => toggleRole(r.value)}
                />
                <Label htmlFor={`role-${r.value}`} className="text-sm font-normal cursor-pointer">{r.label}</Label>
              </div>
            ))}
            <p className="text-xs text-muted-foreground mt-1">Leave all unchecked to pin for all roles.</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button size="sm" onClick={handlePin}>
            <Pin className="w-3.5 h-3.5" /> Pin Item
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}