import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Printer, Send, Loader2 } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import EmailToInput from '@/components/ui/EmailToInput';
import { useRecentToEmails } from '@/lib/useRecentToEmails';

export default function ContractorInvoiceDialog({ open, onOpenChange, contractor }) {
  const [sending, setSending] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState('');
  const { recent: recentTo, record: recordTo } = useRecentToEmails();

  const jobs = contractor?.jobs || [];
  const totalTradeCost = jobs.reduce((s, j) => s + j.mgmtFee, 0);
  const today = format(new Date(), 'MMMM d, yyyy');
  const invoiceNumber = `INV-${contractor?.name?.replace(/\s+/g, '').slice(0, 6).toUpperCase()}-${Date.now().toString().slice(-5)}`;

  const buildInvoiceHtml = () => {
    const rows = jobs.map((job, i) => `
      <tr style="background:${i % 2 === 0 ? '#fff' : '#f9fafb'}">
        <td style="padding:8px 12px;font-size:12px;border-bottom:1px solid #eee">${job.quoteNumber}</td>
        <td style="padding:8px 12px;font-size:12px;border-bottom:1px solid #eee">${job.customerName}</td>
        <td style="padding:8px 12px;font-size:12px;border-bottom:1px solid #eee">${job.renovationType || '—'}</td>
        <td style="padding:8px 12px;font-size:12px;border-bottom:1px solid #eee">${job.assignedTrade || contractor?.trade || '—'}</td>
        <td style="padding:8px 12px;font-size:12px;border-bottom:1px solid #eee">${job.status}</td>
        <td style="padding:8px 12px;font-size:12px;border-bottom:1px solid #eee;text-align:right;font-weight:600">${formatCurrency(job.mgmtFee)}</td>
      </tr>
    `).join('');

    return `
      <html><head>
        <title>Invoice — ${contractor?.name} — ${invoiceNumber}</title>
        <style>* { margin:0;padding:0;box-sizing:border-box; } body { font-family:-apple-system,sans-serif;color:#1a1a2e;padding:40px;font-size:12px; } @media print { body { padding:20px; } }</style>
      </head><body>
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:30px;border-bottom:4px solid #F26522;padding-bottom:20px">
          <div>
            <h1 style="font-size:22px;font-weight:800;color:#1B2A4A"><span style="color:#F26522">Tri Coast</span> Renovations</h1>
            <p style="font-size:11px;color:#888;margin-top:4px">Contractor Invoice</p>
          </div>
          <div style="text-align:right">
            <p style="font-size:14px;font-weight:700;color:#1B2A4A">${invoiceNumber}</p>
            <p style="font-size:11px;color:#666;margin-top:2px">Date: ${today}</p>
          </div>
        </div>
        <div style="background:#f8f9fa;border-radius:8px;padding:14px;margin-bottom:24px;border-left:4px solid #1B2A4A">
          <p style="font-size:10px;font-weight:700;color:#888;text-transform:uppercase;margin-bottom:6px">Issued To</p>
          <p style="font-size:14px;font-weight:700">${contractor?.name || ''}</p>
          ${contractor?.email ? `<p style="font-size:11px;color:#555;margin-top:2px">${contractor.email}</p>` : ''}
          ${contractor?.phone ? `<p style="font-size:11px;color:#555">${contractor.phone}</p>` : ''}
          ${contractor?.trade ? `<p style="font-size:11px;color:#555;margin-top:4px">Trade: <strong>${contractor.trade}</strong></p>` : ''}
        </div>
        <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
          <thead>
            <tr>
              <th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Quote #</th>
              <th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Customer</th>
              <th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Renovation</th>
              <th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Trade</th>
              <th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Status</th>
              <th style="background:#1B2A4A;color:white;text-align:right;padding:8px 12px;font-size:11px">Amount</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
          <tfoot>
            <tr>
              <td colspan="5" style="padding:10px 12px;font-weight:700;background:#1B2A4A;color:white;font-size:12px">Total Trade Cost</td>
              <td style="padding:10px 12px;text-align:right;font-weight:700;background:#F26522;color:white;font-size:13px">${formatCurrency(totalTradeCost)}</td>
            </tr>
          </tfoot>
        </table>
        <div style="margin-top:40px;display:grid;grid-template-columns:1fr 1fr;gap:40px">
          <div><div style="border-bottom:1px solid #ccc;height:40px;margin-bottom:6px"></div><p style="font-size:10px;color:#888">Contractor Signature</p></div>
          <div><div style="border-bottom:1px solid #ccc;height:40px;margin-bottom:6px"></div><p style="font-size:10px;color:#888">Date</p></div>
        </div>
      </body></html>
    `;
  };

  const handlePrint = () => {
    const w = window.open('', '_blank');
    w.document.write(buildInvoiceHtml());
    w.document.close();
    setTimeout(() => w.print(), 250);
  };

  const handleSendEmail = async () => {
    const email = recipientEmail || contractor?.email;
    if (!email) { toast.error('No email address available'); return; }
    recordTo([email]);
    setSending(true);
    const html = buildInvoiceHtml();
    await base44.functions.invoke('sendEmail', {
      to: [email],
      subject: `Invoice ${invoiceNumber} — Tri Coast Renovations`,
      body: html,
    });
    setSending(false);
    toast.success(`Invoice sent to ${email}`);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Generate Invoice — {contractor?.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-1">
          <div className="bg-muted/40 rounded-lg p-4 space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Invoice #</span><span className="font-mono font-medium">{invoiceNumber}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Date</span><span>{today}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Jobs Included</span><span>{jobs.length}</span></div>
            <div className="flex justify-between text-base font-bold border-t pt-2 mt-2"><span>Total Trade Cost</span><span className="text-primary">{formatCurrency(totalTradeCost)}</span></div>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Send to (email)</Label>
            <EmailToInput
              multiple={false}
              value={recipientEmail || contractor?.email || ''}
              onChange={setRecipientEmail}
              recent={recentTo}
              placeholder="contractor@example.com"
              inputClassName="h-9 text-sm"
            />
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="outline" onClick={handlePrint} className="gap-2">
            <Printer className="w-4 h-4" /> Print / Download
          </Button>
          <Button onClick={handleSendEmail} disabled={sending} className="gap-2">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sending ? 'Sending...' : 'Send Invoice'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}