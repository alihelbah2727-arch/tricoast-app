import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { folderOptions } from './folderTree';

export default function MoveDocumentDialog({ open, onOpenChange, document, folders, onMove }) {
  const [target, setTarget] = useState('root');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setTarget(document?.folder_id || 'root');
  }, [open, document]);

  const handleMove = async () => {
    setSaving(true);
    try {
      await onMove(target === 'root' ? '' : target);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Move document</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground truncate">{document?.title}</p>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger><SelectValue placeholder="Choose a folder" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="root">Top level (no folder)</SelectItem>
              {folderOptions(folders).map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  <span style={{ paddingLeft: `${f.depth * 12}px` }}>{f.name}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button onClick={handleMove} disabled={saving || !target}>Move</Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}