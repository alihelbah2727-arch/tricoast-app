import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Loader2, Mail, Send } from 'lucide-react';
import { toast } from 'sonner';

/**
 * Composer shown when a subcontractor emails the installer their scope. The
 * message is written here and the scope link is appended automatically, so the
 * installer always receives a working link.
 */
export default function SendInstallerScopeDialog({
  open,
  onOpenChange,
  quote,
  trade,
  installerName,
  installerEmail,
  scopeSummary = '',
  getLink,
  onSent,
}) {
  const { user } = useAuth();
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const defaultMessage = [
    `Hi ${installerName},`,
    '',
    `You have been assigned the ${trade} scope of work for ${quote?.customer_name || 'this job'}${quote?.quote_number ? ` (${quote.quote_number})` : ''}${scopeSummary}.`,
  ].join('\n');

  useEffect(() => {
    if (open) setMessage(defaultMessage);
  }, [open, installerName, trade]);

  const handleSend = async () => {
    if (!installerEmail) return toast.error('No email on file for this installer');
    setSending(true);
    try {
      const link = await getLink();
      const url = `${window.location.origin}${link.path || `/installer-scope/${link.token}`}`;
      const body = [
        message.trim(),
        '',
        `Open your scope here: ${url}`,
        '',
        'The link opens without signing in.',
        '',
        user?.full_name || '',
      ].join('\n');

      const res = await base44.functions.invoke('sendEmail', {
        to: installerEmail,
        subject: `${trade} scope of work — ${quote?.customer_name || quote?.quote_number || 'Job'}`,
        body,
        sent_by_email: user?.email || '',
        from_name: user?.full_name || 'Tri Coast OS',
      });
      if (res?.data?.success === false || res?.data?.error) {
        throw new Error(res.data.error || 'Could not send the email');
      }
      toast.success(`Scope link emailed to ${installerEmail}`);
      onSent?.();
      onOpenChange(false);
    } catch (e) {
      toast.error(e?.response?.data?.error || e?.message || 'Could not send the scope');
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Mail className="w-4 h-4 text-primary" /> Send {trade} Scope
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="rounded-lg border bg-muted/20 px-3 py-2 text-xs">
            <p className="font-medium text-foreground">{installerName || 'Installer'}</p>
            <p className="text-muted-foreground">{installerEmail}</p>
          </div>

          <div>
            <Label className="text-xs">Message</Label>
            <Textarea
              className="mt-1 text-sm min-h-[120px]"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Add a message for the installer..."
            />
            <p className="text-[11px] text-muted-foreground mt-1">
              The scope link is added to the end of the email automatically.
            </p>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={sending}>
            Cancel
          </Button>
          <Button onClick={handleSend} disabled={sending} className="gap-1.5">
            {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            {sending ? 'Sending...' : 'Send Scope'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}