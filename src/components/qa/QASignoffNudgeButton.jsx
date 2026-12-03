import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { BellRing, Loader2 } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';

/**
 * Reminds the reviewer about a sign-off that is still pending.
 * Shown to the test manager who submitted the request, and to admins for any open request.
 */
export default function QASignoffNudgeButton({ signoff, onSent }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [sending, setSending] = useState(false);

  const pending = signoff?.status === 'Pending';
  const mine =
    !!signoff &&
    !!user?.email &&
    String(signoff.requested_by_email || '').toLowerCase() === String(user.email).toLowerCase();
  // Admins can nudge any open request; everyone else only the ones they submitted.
  const canNudge = mine || String(user?.role || '').toLowerCase() === 'admin';
  if (!pending || !canNudge) return null;

  const reviewer = signoff.approver_name || signoff.approver_email || 'the admin';

  const nudge = async () => {
    setSending(true);
    try {
      const res = await base44.functions.invoke('nudgeQATestSignoff', { signoff_id: signoff.id });
      const data = res?.data || {};
      toast({
        title: 'Reminder sent',
        description: data.email_error
          ? 'The reminder was recorded, but the email could not be delivered.'
          : reviewer + ' has been reminded.',
        variant: data.email_error ? 'destructive' : 'default',
      });
      onSent?.();
    } catch (error) {
      toast({
        title: 'Could not send the reminder',
        description: error?.response?.data?.error || error?.message || 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <Button
      size="sm"
      variant="outline"
      onClick={nudge}
      disabled={sending}
      title={'Remind ' + reviewer + ' that this sign-off is still waiting'}
      className="border-amber-200 text-amber-700 hover:bg-amber-50"
    >
      {sending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <BellRing className="mr-1 h-3.5 w-3.5" />}
      Nudge
    </Button>
  );
}