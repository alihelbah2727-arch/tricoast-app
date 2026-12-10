import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { buildInstallerScopeHtml } from '@/lib/buildInstallerScopeHtml';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Loader2, Mail, Send } from 'lucide-react';
import { toast } from 'sonner';

/**
 * Composer shown when a subcontractor emails the installer their scope. The
 * message is written here and the scope document — the same one the preview
 * shows, priced for this installer — is generated as a PDF and attached to the
 * email, so the installer receives the document itself rather than a link.
 */
export default function SendInstallerScopeDialog({
  open,
  onOpenChange,
  quote,
  trade,
  installerName,
  installerEmail,
  scopeSummary = '',
  options,
  lineItemIds = [],
  priceOverrides = [],
  onSent,
}) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const { data: serviceLines = [], isLoading: linesLoading } = useQuery({
    queryKey: ['installer-scope-send-lines', quote?.id],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: quote.id }),
    enabled: !!open && !!quote?.id,
    staleTime: 60000,
  });

  // The pay the subcontractor set this installer on each line — the document
  // shows those amounts, never the trade's whole payout.
  const { data: payAllocations = [], isLoading: payLoading } = useQuery({
    queryKey: ['installer-pay-allocations', quote?.id, trade, installerName],
    queryFn: () => base44.entities.InstallerPayAllocation.filter({ quote_id: quote.id, trade }, null, 500),
    enabled: !!open && !!quote?.id && !!trade,
    staleTime: 15000,
  });

  const defaultMessage = [
    `Hi ${installerName},`,
    '',
    `You have been assigned the ${trade} scope of work for ${quote?.customer_name || 'this job'}${quote?.quote_number ? ` (${quote.quote_number})` : ''}${scopeSummary}.`,
  ].join('\n');

  useEffect(() => {
    if (open) setMessage(defaultMessage);
  }, [open, installerName, trade]);

  const html = useMemo(() => {
    if (!open || linesLoading) return '';
    return buildInstallerScopeHtml({
      quote,
      serviceLines,
      trade,
      options,
      installerName,
      lineItemIds,
      priceOverrides,
      payAllocations,
    });
  }, [open, quote, serviceLines, trade, options, installerName, lineItemIds, priceOverrides, payAllocations, linesLoading]);

  const handleSend = async () => {
    if (!installerEmail) return toast.error('No email on file for this installer');
    if (!html) return toast.error('The scope document is still loading');
    setSending(true);
    try {
      const res = await base44.functions.invoke('sendInstallerScopePDF', {
        quoteId: quote.id,
        trade,
        toEmail: installerEmail,
        installerName,
        message: message.trim(),
        htmlContent: html,
      });
      if (res?.data?.success === false || res?.data?.error) {
        throw new Error(res.data.error || 'Could not send the email');
      }
      toast.success(`Scope PDF emailed to ${installerEmail}`);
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
              The {trade} scope is attached to the email as a PDF.
            </p>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={sending}>
            Cancel
          </Button>
          <Button onClick={handleSend} disabled={sending || !html} className="gap-1.5">
            {sending || payLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            {sending ? 'Generating PDF...' : 'Send Scope'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}