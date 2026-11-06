import React from 'react';
import { Button } from '@/components/ui/button';
import { Trash2, X } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

/**
 * Bulk-action bar shown above the intake table when at least one lead is
 * selected. Deletion is confirmed first because it also removes any quotes
 * raised from the selected leads.
 */
export default function LeadIntakeSelectionBar({ count, deleting, onDelete, onClear }) {
  if (!count) return null;

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2">
      <span className="text-sm font-medium text-foreground">
        {count} lead{count !== 1 ? 's' : ''} selected
      </span>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onClear} disabled={deleting} className="gap-1.5">
          <X className="w-3.5 h-3.5" /> Clear
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" size="sm" disabled={deleting} className="gap-1.5">
              <Trash2 className="w-3.5 h-3.5" />
              {deleting ? 'Deleting…' : `Delete ${count}`}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Delete {count} lead{count !== 1 ? 's' : ''}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                This permanently removes the selected leads from intake. Any quotes raised from them
                are removed as well. This cannot be undone from here.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={onDelete}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}