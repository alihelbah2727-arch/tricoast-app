import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import SignatureEditor from '@/components/settings/SignatureEditor';

/**
 * Drop-in trigger that lets a user build/save their TriCoast email signature
 * from within any send dialog (quotes, contracts, scopes, POs, rough materials).
 * Saved signatures are automatically embedded in outgoing system emails.
 */
export default function SignatureManagerDialog({ triggerLabel = 'My Email Signature', className = '' }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`text-xs text-primary hover:underline inline-flex items-center gap-1 ${className}`}
      >
        {triggerLabel}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>My Email Signature</DialogTitle>
          </DialogHeader>
          <SignatureEditor embedded />
        </DialogContent>
      </Dialog>
    </>
  );
}