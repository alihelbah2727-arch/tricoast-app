import React from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { RotateCcw } from 'lucide-react';

/**
 * Confirmation for reversing an approval. The item goes back to Pending and
 * returns to the approval queue; its content and pricing are left untouched.
 */
export default function UnapproveConfirmDialog({ open, itemType = 'approval', itemLabel, onConfirm, onCancel }) {
  return (
    <AlertDialog open={open} onOpenChange={(v) => { if (!v) onCancel?.(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Unapprove this {itemType}?</AlertDialogTitle>
          <AlertDialogDescription>
            {itemLabel ? <><strong>{itemLabel}</strong> will </> : 'It will '}
            go back to Pending and re-enter the approval queue for another review.
            The content and pricing stay as they are.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancel}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className="gap-1.5 bg-amber-600 text-white hover:bg-amber-700"
          >
            <RotateCcw className="w-4 h-4" /> Unapprove
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}