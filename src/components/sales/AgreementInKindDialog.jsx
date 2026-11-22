import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, FileSignature } from 'lucide-react';

// Consent prompt shown before a consultant submits a commission invoice to the office.
// Captures the consultant's name and company, and renders the "Agreement in Kind"
// authorization text. On "I Agree & Submit" the parent proceeds with the real send.
export default function AgreementInKindDialog({ open, onOpenChange, onAgree, submitting, defaultName = '' }) {
  const [name, setName] = useState(defaultName);
  const [company, setCompany] = useState('');

  useEffect(() => {
    if (open) {
      setName(defaultName || '');
      setCompany('');
    }
  }, [open, defaultName]);

  const canSubmit = name.trim().length > 0 && company.trim().length > 0;
  const nameDisplay = name.trim() || '_______';
  const companyDisplay = company.trim() || 'Company name and/or Numbered Company';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSignature className="w-5 h-5 text-primary" /> Agreement in Kind
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <p className="text-xs text-muted-foreground">
            Please complete and accept the authorization below before submitting your commission invoice.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Your Name</Label>
              <Input value={name} onChange={e => setName(e.target.value)} placeholder="Full name" />
            </div>
            <div className="space-y-1.5">
              <Label>Company Name / Numbered Company</Label>
              <Input value={company} onChange={e => setCompany(e.target.value)} placeholder="e.g. 1234567 Ontario Inc." />
            </div>
          </div>
          <div className="rounded-lg border bg-muted/30 p-4 text-sm leading-relaxed text-foreground">
            <p className="font-semibold mb-2">Agreement in Kind</p>
            <p>
              I <span className="font-semibold text-primary">{nameDisplay}</span> on behalf of{' '}
              <span className="font-semibold text-primary">{companyDisplay}</span> authorize and request
              TriCoast Renovations to create and generate on behalf of{' '}
              <span className="font-semibold text-primary">{companyDisplay}</span> invoices for the sole
              purpose of creating invoices.
            </p>
            <p className="mt-2">
              The above named company forever releases TriCoast Renovations and its Heirs for any and all
              tax liabilities due to be paid to the CRA by the named above &ldquo;Agent&rdquo;.
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>Cancel</Button>
          <Button onClick={() => onAgree(name.trim(), company.trim())} disabled={!canSubmit || submitting} className="gap-1.5">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSignature className="w-4 h-4" />}
            I Agree & Submit
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}