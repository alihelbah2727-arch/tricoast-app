import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';
import { Mail } from 'lucide-react';
import SignatureManagerDialog from '@/components/settings/SignatureManagerDialog';
import EmailToInput from '@/components/ui/EmailToInput';
import { useRecentToEmails } from '@/lib/useRecentToEmails';

export default function SendRoughMaterialsEmailDialog({ open, onOpenChange, list, items }) {
  const { toast } = useToast();
  const { recent: recentTo, record: recordTo } = useRecentToEmails();
  const [to, setTo] = useState(list?.customer_email ? [list.customer_email] : []);
  const [cc, setCc] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const buildEmailBody = () => {
    const tableRows = items.map((item, idx) => `
      <tr style="border-bottom:1px solid #eee;">
        <td style="padding:6px 8px;color:#555;">${idx + 1}</td>
        <td style="padding:6px 8px;font-weight:500;">${item.description || ''}</td>
        <td style="padding:6px 8px;font-family:monospace;font-size:12px;">${item.sku || '—'}</td>
        <td style="padding:6px 8px;text-align:right;">${item.store_qty || 0}</td>
        <td style="padding:6px 8px;text-align:right;">${item.shop_qty || 0}</td>
        <td style="padding:6px 8px;">${item.colour || '—'}</td>
        <td style="padding:6px 8px;">${item.unit || '—'}</td>
        <td style="padding:6px 8px;text-align:right;">${item.unit_price ? `$${Number(item.unit_price).toFixed(2)}` : '—'}</td>
        <td style="padding:6px 8px;color:#888;font-size:12px;">${item.notes || ''}</td>
      </tr>`).join('');

    return `
      <div style="font-family:Arial,sans-serif;max-width:800px;margin:0 auto;">
        <div style="background:#1e3a5f;padding:20px 28px;">
          <h1 style="color:#fff;margin:0;font-size:20px;font-weight:700;letter-spacing:0.5px;">TRI COAST HOME SERVICES</h1>

        </div>
        <div style="height:4px;background:#f97316;"></div>
        <div style="padding:24px 28px;background:#fff;">
          <h2 style="margin:0 0 4px;font-size:16px;color:#1a1a1a;">Rough Materials List</h2>
          <div style="display:flex;gap:32px;margin:16px 0;padding:12px 16px;background:#f9fafb;border-radius:6px;font-size:13px;">
            <div><span style="color:#888;font-size:11px;font-weight:600;text-transform:uppercase;">Customer</span><br/><strong>${list?.customer_name || ''}</strong></div>
            ${list?.quote_number ? `<div><span style="color:#888;font-size:11px;font-weight:600;text-transform:uppercase;">Quote #</span><br/><strong>${list.quote_number}</strong></div>` : ''}
            <div><span style="color:#888;font-size:11px;font-weight:600;text-transform:uppercase;">Items</span><br/><strong>${items.length}</strong></div>
  
          </div>
          ${message ? `<p style="font-size:14px;color:#333;margin:0 0 20px;white-space:pre-wrap;">${message}</p>` : ''}
          <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
              <tr style="background:#f97316;color:#fff;">
                <th style="padding:8px;text-align:left;font-weight:600;">#</th>
                <th style="padding:8px;text-align:left;font-weight:600;">Description</th>
                <th style="padding:8px;text-align:left;font-weight:600;">SKU</th>
                <th style="padding:8px;text-align:right;font-weight:600;">Store</th>
                <th style="padding:8px;text-align:right;font-weight:600;">Shop</th>
                <th style="padding:8px;text-align:left;font-weight:600;">Colour</th>
                <th style="padding:8px;text-align:left;font-weight:600;">Unit</th>
                <th style="padding:8px;text-align:right;font-weight:600;">Price</th>
                <th style="padding:8px;text-align:left;font-weight:600;">Notes</th>
              </tr>
            </thead>
            <tbody>${tableRows}</tbody>
          </table>
          <div style="margin-top:32px;padding-top:16px;border-top:2px solid #f97316;font-size:11px;color:#aaa;">
            Tri Coast Home Services — Confidential · Generated ${new Date().toLocaleDateString('en-CA')}
          </div>
        </div>
      </div>`;
  };

  const handleSend = async () => {
    if (!to.length) return;
    recordTo(to);
    setSending(true);
    try {
      const recipients = to;
      const ccList = cc.split(',').map(e => e.trim()).filter(Boolean);
      const subject = `Rough Materials List — ${list?.customer_name || ''} ${list?.quote_number ? `(${list.quote_number})` : ''}`;
      const response = await base44.functions.invoke('sendRoughMaterialsEmail', {
        to: recipients,
        cc: ccList,
        subject,
        htmlBody: buildEmailBody(),
      });
      if (response.data?.error) throw new Error(response.data.error);
      toast({ title: 'Email sent', description: `Sent to ${recipients.join(', ')}` });
      onOpenChange(false);
    } catch (err) {
      toast({ title: 'Failed to send', description: err.message, variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-orange-500" /> Send Rough Materials Report
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>To <span className="text-destructive">*</span></Label>
            <EmailToInput
              multiple
              value={to}
              onChange={setTo}
              recent={recentTo}
              placeholder="customer@email.com"
            />
          </div>
          <div className="space-y-1.5">
            <Label>CC <span className="text-muted-foreground text-xs">(comma-separated)</span></Label>
            <Input
              value={cc}
              onChange={e => setCc(e.target.value)}
              placeholder="manager@company.com, pm@company.com"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Message <span className="text-muted-foreground text-xs">(optional)</span></Label>
            <Textarea
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="Add a note to include at the top of the email..."
              rows={3}
              className="resize-none text-sm"
            />
            <div className="flex items-center justify-end mt-1.5">
              <SignatureManagerDialog onInsert={({ plainText }) => {
                setMessage((prev) => prev && prev.includes(plainText)
                  ? prev
                  : (prev ? prev + (prev.endsWith('\n') ? '\n' : '\n\n') + plainText : plainText));
              }} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={sending}>Cancel</Button>
          <Button onClick={handleSend} disabled={sending || to.length === 0} className="gap-2">
            <Mail className="w-4 h-4" /> {sending ? 'Sending...' : 'Send Report'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}