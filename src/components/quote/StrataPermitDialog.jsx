import React from 'react';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Building2 } from 'lucide-react';

export default function StrataPermitDialog({ open, onAnswer }) {
  return (
    <AlertDialog open={open}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-blue-600" />
            Strata / Condo Building
          </AlertDialogTitle>
          <AlertDialogDescription className="text-base">
            Does the strata require permits for this renovation?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => onAnswer(false)} className="flex-1">
            No
          </Button>
          <Button onClick={() => onAnswer(true)} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white">
            Yes — Permits Required
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}