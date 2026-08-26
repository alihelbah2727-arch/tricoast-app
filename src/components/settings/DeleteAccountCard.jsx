import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogAction, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { Trash2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

export default function DeleteAccountCard() {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (confirm !== 'DELETE') {
      toast.error('Please type DELETE to confirm');
      return;
    }
    setDeleting(true);
    try {
      await base44.functions.invoke('deleteAccount', { confirmation: confirm });
      toast.success('Account deletion requested. Signing you out…');
      setOpen(false);
      setTimeout(() => { base44.auth.logout(); }, 1500);
    } catch (error) {
      toast.error(error?.response?.data?.error || error.message || 'Failed to delete account');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Card className="p-6 border-destructive/30">
      <div className="flex items-center gap-3 mb-3">
        <div className="p-2.5 rounded-xl bg-destructive/10">
          <Trash2 className="w-5 h-5 text-destructive" />
        </div>
        <div>
          <h2 className="font-semibold text-destructive">Delete Account</h2>
          <p className="text-sm text-muted-foreground">Permanently delete your account and all associated data. This action cannot be undone.</p>
        </div>
      </div>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogTrigger asChild>
          <Button variant="destructive" className="gap-2">
            <Trash2 className="w-4 h-4" /> Delete Account
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes your account, your profile, and all data linked to your email — including quotes, leads, and activity you own. This action cannot be undone. To confirm, type <strong>DELETE</strong> below.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="Type DELETE" />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting || confirm !== 'DELETE'}
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Delete Account'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}