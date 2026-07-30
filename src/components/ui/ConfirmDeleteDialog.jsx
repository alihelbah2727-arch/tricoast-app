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

/**
 * Reusable confirmation dialog for delete actions.
 *
 * Usage:
 *   const [deleteTarget, setDeleteTarget] = useState(null);
 *   <ConfirmDeleteDialog
 *     open={!!deleteTarget}
 *     onConfirm={() => { handleDelete(deleteTarget); setDeleteTarget(null); }}
 *     onCancel={() => setDeleteTarget(null)}
 *     itemName="this quote"   // optional, shown in description
 *   />
 */
export default function ConfirmDeleteDialog({ open, onConfirm, onCancel, title, description, itemName }) {
  return (
    <AlertDialog open={open} onOpenChange={(v) => { if (!v) onCancel(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title || 'Are you sure?'}</AlertDialogTitle>
          <AlertDialogDescription>
            {description || (
              <>
                This will permanently delete{itemName ? <> <strong>{itemName}</strong></> : ' this item'}.
                This action cannot be undone.
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancel}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}