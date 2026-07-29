import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Send } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

function buildRoughMaterialsHtml(items, type, quoteNumber, customerName) {
  const rows = items.map(item => `
    <tr>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;">${item.description || '—'}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;font-family:monospace;font-size:12px;">${item.sku || '—'}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;text-align:center;">${type === 'store' ? item.store_qty : item.shop_qty}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;">${item.unit || '—'}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;">${item.colour || '—'}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;font-size:12px;color:#666;">${item.notes || ''}</td>
    </tr>
  `).join('');

  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/>
<style>
  body { font-family: Arial, sans-serif; font-size: 13px; color: #333; margin: 0; padding: 24px; }
  h2 { color: #F26522; margin-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; }
  th { background: #F26522; color: white; padding: 8px 12px; text-align: left; font-size: 12px; }
  tr:nth-child(even) td { background: #f9f9f9; }
</style>
</head>
<body>
  <h2>Rough Materials — ${type === 'store' ? 'Store Order' : 'Shop Inventory'}</h2>
  <p><strong>Quote:</strong> ${quoteNumber || '—'} &nbsp;|&nbsp; <strong>Customer:</strong> ${customerName || '—'}</p>
  <table>
    <thead>
      <tr>
        <th>Description</th>
        <th>SKU</th>
        <th>Qty</th>
        <th>Unit</th>
        <th>Colour</th>
        <th>Notes</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`;
}

export default function SendRoughMaterialsDialog({ open, onClose, type, items, quoteNumber, customerName }) {
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const filteredItems = items.filter(i => (type === 'store' ? i.store_qty : i.shop_qty) > 0);
  const typeLabel = type === 'store' ? 'Store Order' : 'Shop Inventory';

  const handleSend = async () => {
    if (!to.trim()) { toast.error('Please enter a recipient email'); return; }
    setSending(true);
    try {
      const poHtml = buildRoughMaterialsHtml(filteredItems, type, quoteNumber, customerName);
      const ccList = cc.trim() ? cc.split(',').map(e => e.trim()).filter(Boolean) : [];
      const bodyIntro = message.trim()
        ? `<p style="margin-bottom:16px;">${message.trim().replace(/\n/g, '<br/>')}</p>`
        : `<p>Please find the attached rough materials list (${typeLabel}) for <strong>${customerName || 'the customer'}</strong> (Quote: ${quoteNumber || '—'}).</p>`;

      await base44.functions.sendPOEmail({
        to: [to.trim()],
        cc: ccList,
        subject: `Rough Materials – ${typeLabel} – ${quoteNumber || ''}`,
        body: bodyIntro,
        po_html: poHtml,
        po_filename: `RoughMaterials-${typeLabel.replace(' ', '')}-${quoteNumber || 'order'}.pdf`,
        quote_number: quoteNumber,
        customer_name: customerName,
      });
      toast.success(`${typeLabel} list sent successfully`);
      setTo('');
      setCc('');
      setMessage('');
      onClose();
    } catch (e) {
      toast.error('Failed to send: ' + e.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Send Rough Materials — {typeLabel}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <p className="text-sm text-muted-foreground">
            Sending <strong>{filteredItems.length}</strong> item{filteredItems.length !== 1 ? 's' : ''} with qty &gt; 0.
          </p>
          <div className="space-y-1.5">
            <Label>To</Label>
            <Input
              placeholder="supplier@example.com"
              value={to}
              onChange={e => setTo(e.target.value)}
              type="email"
            />
          </div>
          <div className="space-y-1.5">
            <Label>CC <span className="text-muted-foreground font-normal">(optional, comma-separated)</span></Label>
            <Input
              placeholder="manager@example.com, ops@example.com"
              value={cc}
              onChange={e => setCc(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Message <span className="text-muted-foreground font-normal">(optional)</span></Label>
            <textarea
              className="w-full min-h-[80px] rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-none"
              placeholder="Add a note to the recipient..."
              value={message}
              onChange={e => setMessage(e.target.value)}
              rows={3}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose} disabled={sending}>Cancel</Button>
            <Button onClick={handleSend} disabled={sending || filteredItems.length === 0} className="gap-2">
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Send PDF
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}