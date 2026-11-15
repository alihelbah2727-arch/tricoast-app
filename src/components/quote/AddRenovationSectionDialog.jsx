import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/** Adds one renovation section to the quote: a renovation type plus an optional name. */
export default function AddRenovationSectionDialog({ open, onOpenChange, renovationTypes = [], defaultType = '', onAdd }) {
  const [type, setType] = useState(defaultType);
  const [name, setName] = useState('');

  useEffect(() => {
    if (open) {
      setType(defaultType || renovationTypes[0] || '');
      setName('');
    }
  }, [open, defaultType, renovationTypes]);

  const submit = () => {
    if (!type) return;
    onAdd({ renovation_type: type, name: name.trim() });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add renovation type</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-1">
          <div className="space-y-1.5">
            <Label className="text-xs">Renovation type</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger className="h-9">
                <SelectValue placeholder="Choose a renovation type" />
              </SelectTrigger>
              <SelectContent>
                {renovationTypes.map((rt) => (
                  <SelectItem key={rt} value={rt}>{rt}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Section name (optional)</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Main Bathroom" onKeyDown={(e) => e.key === 'Enter' && submit()} />
            <p className="text-[11px] text-muted-foreground">
              The name separates sections that share a renovation type — leave it blank to use the type.
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={!type}>Add section</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}