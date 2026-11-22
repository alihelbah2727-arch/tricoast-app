import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, FlaskConical } from 'lucide-react';

const PHRASE = 'RESTORE TEST';

export default function RestoreDrillConfirm({ open, point, sampleSize, running, onCancel, onConfirm }) {
  const [typed, setTyped] = useState('');
  const ready = typed.trim() === PHRASE;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && !running) { setTyped(''); onCancel(); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Run isolated test restore</DialogTitle>
          <DialogDescription>
            Backup {point?.date} ({point?.kind}). Up to {sampleSize} records per entity are replayed in memory with fresh ids and checked against the backup. No production record is written, changed or deleted.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <label className="text-xs font-medium text-muted-foreground">Type <span className="font-mono">{PHRASE}</span> to confirm</label>
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={PHRASE} disabled={running} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => { setTyped(''); onCancel(); }} disabled={running}>Cancel</Button>
          <Button disabled={!ready || running} onClick={() => onConfirm(typed.trim(), () => setTyped(''))}>
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <FlaskConical className="w-4 h-4" />}
            Run test restore
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}