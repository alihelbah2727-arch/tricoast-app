import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, ShieldAlert } from 'lucide-react';
import { OPEN_BUG_STATUSES } from '@/lib/qaConfig';
import { errorMessage } from '@/lib/releaseGate';

/**
 * Authorises a documented High-severity exception for one release. Critical bugs
 * can never be waived, so only unresolved High bugs for this release are offered.
 */
export default function QAReleaseWaiveDialog({ open, onOpenChange, release, onChanged }) {
  const [bugs, setBugs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [bugId, setBugId] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBugId('');
    setReason('');
    setLoading(true);
    base44.entities.QABug
      .filter({ severity: 'High', status: { $in: OPEN_BUG_STATUSES }, is_deleted: { $ne: true } }, { sort: '-created_date', limit: 50 })
      .then((page) => {
        const rows = (page?.items || []).filter((bug) => {
          const bugRelease = String(bug.release || '').trim();
          return !bugRelease || bugRelease === String(release?.version || '').trim();
        });
        setBugs(rows);
        if (rows.length === 1) setBugId(rows[0].id);
      })
      .catch(() => setBugs([]))
      .finally(() => setLoading(false));
  }, [open, release?.version]);

  const save = async () => {
    if (!bugId) {
      toast.error('Choose the bug this exception covers.');
      return;
    }
    if (reason.trim().length < 10) {
      toast.error('Document why this High bug is acceptable in this release.');
      return;
    }
    setSaving(true);
    try {
      const res = await base44.functions.invoke('decideRelease', { action: 'waive_bug', release_id: release.id, bug_id: bugId, reason: reason.trim() });
      toast.success('Exception recorded.');
      onOpenChange?.(false);
      onChanged?.(res?.data?.release || null);
    } catch (error) {
      toast.error(errorMessage(error, 'Could not record the exception.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Authorise a High-severity exception</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            An exception covers one unresolved High bug in release {release?.version}. It is recorded against your name and the commit
            that is current now. Critical bugs cannot be waived — they must be fixed or closed.
          </p>

          <div>
            <Label>Unresolved High bug</Label>
            {loading ? (
              <div className="flex justify-center py-3"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /></div>
            ) : bugs.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                No unresolved High bugs are open against this release, so there is nothing to waive.
              </p>
            ) : (
              <Select value={bugId} onValueChange={setBugId}>
                <SelectTrigger><SelectValue placeholder="Choose a bug" /></SelectTrigger>
                <SelectContent>
                  {bugs.map((bug) => (
                    <SelectItem key={bug.id} value={bug.id}>
                      {(bug.bug_id ? bug.bug_id + ' · ' : '') + (bug.title || 'Untitled') + (bug.module ? ' (' + bug.module + ')' : '')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div>
            <Label htmlFor="qa-waive-reason">Why is this acceptable in this release?</Label>
            <Textarea id="qa-waive-reason" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Impact, workaround and when it will be fixed" />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange?.(false)} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving || !bugs.length}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldAlert className="mr-2 h-4 w-4" />}
            Authorise exception
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}