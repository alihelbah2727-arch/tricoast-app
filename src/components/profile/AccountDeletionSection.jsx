import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Trash2, AlertTriangle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

export default function AccountDeletionSection({ userEmail }) {
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  const canConfirm = confirmText.trim().toUpperCase() === 'DELETE';

  const handleDelete = async () => {
    if (!canConfirm) return;
    setDeleting(true);
    try {
      await base44.functions.invoke('deleteMyAccount', {});
      toast.success('Your account has been deleted.');
      // Hard redirect to login after the session is destroyed
      setTimeout(() => {
        base44.auth.logout('/login');
      }, 800);
    } catch (e) {
      toast.error(e?.message || 'Failed to delete account');
      setDeleting(false);
    }
  };

  return (
    <Card className="p-6 border-destructive/30">
      <div className="flex items-start gap-3">
        <div className="p-2.5 rounded-xl bg-destructive/10">
          <AlertTriangle className="w-5 h-5 text-destructive" />
        </div>
        <div className="flex-1">
          <h2 className="font-semibold text-destructive">Delete Account</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Permanently delete your account and associated data. This action cannot be undone. You will be signed out immediately.
          </p>
          <Button
            variant="destructive"
            className="mt-4 gap-2"
            onClick={() => { setConfirmText(''); setOpen(true); }}
          >
            <Trash2 className="w-4 h-4" />
            Delete My Account
          </Button>
        </div>
      </div>

      <Dialog open={open} onOpenChange={(o) => { if (!deleting) setOpen(o); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="w-4 h-4" />
              Confirm Account Deletion
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <p className="text-sm text-muted-foreground">
              This will permanently delete the account for <span className="font-semibold text-foreground">{userEmail}</span> and sign you out. This cannot be undone.
            </p>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">
                Type <span className="font-bold text-destructive">DELETE</span> to confirm
              </Label>
              <Input
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="DELETE"
                autoFocus
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={!canConfirm || deleting}
              onClick={handleDelete}
              className="gap-2"
            >
              {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              {deleting ? 'Deleting…' : 'Delete Account'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}