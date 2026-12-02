import React, { useEffect, useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, ShieldCheck } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { useAllUsers } from '@/lib/useAllUsers';
import { PriorityBadge, EnvironmentBadge } from '@/components/qa/QAMetric';

/**
 * Sends a QA test to a chosen admin for sign-off. The selected admin is emailed
 * and the request appears in the Approvals page until they decide it.
 */
export default function QASignoffDialog({ open, onOpenChange, testCase, onSaved }) {
  const { toast } = useToast();
  const { data: users = [], isLoading: usersLoading } = useAllUsers(undefined, { enabled: open });
  const [approverEmail, setApproverEmail] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const admins = useMemo(
    () =>
      users
        .filter((row) => row?.email && String(row.role || '').toLowerCase() === 'admin')
        .sort((a, b) => String(a.full_name || a.email).localeCompare(String(b.full_name || b.email))),
    [users]
  );

  useEffect(() => {
    if (!open) {
      setApproverEmail('');
      setNote('');
      setSaving(false);
    }
  }, [open]);

  const submit = async () => {
    if (!testCase?.id) return;
    if (!approverEmail) {
      toast({ title: 'Choose an admin to review this test', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const res = await base44.functions.invoke('submitQATestSignoff', {
        test_case_id: testCase.id,
        approver_email: approverEmail,
        note: note.trim(),
      });
      const data = res?.data || {};
      const reviewer = data.signoff?.approver_name || 'The admin';
      toast({
        title: 'Sent for approval',
        description: data.email_error
          ? 'The request is saved, but the alert email could not be delivered.'
          : reviewer + ' has been emailed.',
        variant: data.email_error ? 'destructive' : 'default',
      });
      onSaved?.();
      onOpenChange(false);
    } catch (error) {
      toast({
        title: 'Could not send for approval',
        description: error?.response?.data?.error || error?.message || 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-primary" /> Send for sign-off
          </DialogTitle>
          <DialogDescription>
            The admin you pick is emailed and the test waits in the Approvals page until they decide.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-muted/30 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-muted-foreground">{testCase?.test_id || 'TC'}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{testCase?.title}</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <PriorityBadge priority={testCase?.priority} />
              <EnvironmentBadge environment={testCase?.environment} />
              {testCase?.module ? <span className="text-xs text-muted-foreground">{testCase.module}</span> : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Reviewer (admin)</Label>
            <Select value={approverEmail} onValueChange={setApproverEmail} disabled={usersLoading}>
              <SelectTrigger>
                <SelectValue placeholder={usersLoading ? 'Loading admins…' : 'Select an admin'} />
              </SelectTrigger>
              <SelectContent>
                {admins.map((admin) => (
                  <SelectItem key={admin.id || admin.email} value={admin.email}>
                    {admin.full_name || admin.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!usersLoading && admins.length === 0 ? (
              <p className="text-xs text-muted-foreground">No admins found to review this test.</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label>Note for the reviewer (optional)</Label>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              placeholder="Anything they should know before signing off"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button onClick={submit} disabled={saving || !approverEmail}>
            {saving ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <ShieldCheck className="w-4 h-4 mr-1.5" />}
            {saving ? 'Sending…' : 'Send for approval'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}