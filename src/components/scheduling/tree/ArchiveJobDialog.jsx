import React, { useState } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Archive, ArchiveRestore, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { toast } from 'sonner';

/**
 * Confirmation dialog that archives (or unarchives) a job from the Scheduling
 * Hub. Archiving sets manually_archived=true so the job leaves THIS hub's active
 * tree and lands in its Archived tab; the job stays visible and usable
 * everywhere else in the OS (Quotes, Finance, PM, Purchasing). The record stays
 * fully recoverable (Unarchive clears the flag). Available to scheduling, admin,
 * data_admin, and project_manager roles — the same roles that can already
 * update a Quote.
 */
export default function ArchiveJobDialog({ open, onOpenChange, quote, mode = 'archive', onDone }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);

  const canArchive = ['admin', 'data_admin', 'scheduling', 'project_manager'].includes(user?.role);

  if (!quote) return null;
  const isArchive = mode === 'archive';

  const handleAction = async () => {
    setBusy(true);
    try {
      const now = new Date().toISOString();
      if (isArchive) {
        await base44.entities.Quote.update(quote.id, {
          manually_archived: true,
          manually_archived_at: now,
          manually_archived_by: user?.email || '',
        });
        toast.success(`${quote.quote_number || 'Job'} archived`);
      } else {
        await base44.entities.Quote.update(quote.id, {
          manually_archived: false,
          manually_archived_at: null,
          manually_archived_by: '',
        });
        toast.success(`${quote.quote_number || 'Job'} restored to active`);
      }
      onOpenChange(false);
      onDone?.();
    } catch (e) {
      toast.error(isArchive ? 'Could not archive job' : 'Could not restore job');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className={`w-10 h-10 rounded-full flex items-center justify-center mb-1 ${isArchive ? 'bg-amber-100' : 'bg-emerald-100'}`}>
            {isArchive ? <Archive className="w-5 h-5 text-amber-600" /> : <ArchiveRestore className="w-5 h-5 text-emerald-600" />}
          </div>
          <DialogTitle>{isArchive ? 'Archive this job?' : 'Restore this job?'}</DialogTitle>
          <DialogDescription>
            {isArchive
              ? `${quote.quote_number || 'This job'} — ${quote.customer_name || ''} will move to the Archived tab and leave the active scheduling tree only. It stays visible in Quotes, Finance, Project Management and Purchasing, and you can restore it any time.`
              : `${quote.quote_number || 'This job'} — ${quote.customer_name || ''} will return to the active scheduling tree.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button onClick={handleAction} disabled={busy || !canArchive} className={isArchive ? 'bg-amber-600 hover:bg-amber-700 text-white' : ''}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            {isArchive ? 'Archive Job' : 'Restore Job'}
          </Button>
        </DialogFooter>
        {!canArchive && (
          <p className="text-xs text-muted-foreground text-center">Only scheduling, project managers, and admins can archive jobs.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}