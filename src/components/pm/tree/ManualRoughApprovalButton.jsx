import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

const APPROVER_ROLES = ['admin', 'project_manager', 'senior_project_manager'];

/**
 * Signs off rough materials for a job WITHOUT running the Rough Materials
 * Advisor — for jobs that already started or completed and should stop showing
 * up in the "Rough Materials Not Approved" work list. Admin / PM only.
 */
export default function ManualRoughApprovalButton({ quote, compact = false }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!quote?.id || !APPROVER_ROLES.includes(user?.role)) return null;

  const approve = async () => {
    setSaving(true);
    try {
      await base44.functions.invoke('approveRoughMaterialsManually', { quote_id: quote.id });
      queryClient.invalidateQueries({ queryKey: ['pm-dashboard-rough-lists'] });
      queryClient.invalidateQueries({ queryKey: ['roughMaterialLists', quote.quote_number] });
      toast.success('Rough materials marked approved');
      setConfirmOpen(false);
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'Failed to approve');
    }
    setSaving(false);
  };

  return (
    <>
      {compact ? (
        <button
          onClick={() => setConfirmOpen(true)}
          disabled={saving}
          className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline disabled:opacity-60"
        >
          {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />} Mark approved
        </button>
      ) : (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setConfirmOpen(true)}
          disabled={saving}
          title="Sign off rough materials without running the Rough Materials Advisor"
          className="h-8 text-xs gap-1 text-emerald-700 border-emerald-200 hover:bg-emerald-50"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />} Mark approved
        </Button>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={(v) => { if (!v) setConfirmOpen(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark rough materials approved?</AlertDialogTitle>
            <AlertDialogDescription>
              Signs off rough materials for {quote.quote_number || 'this job'} without running the Rough Materials
              Advisor. Nothing is generated and no materials change — the job simply stops showing as needing
              approval.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirmOpen(false)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); approve(); }}
              disabled={saving}
              className="bg-emerald-600 text-white hover:bg-emerald-700"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Mark approved'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}