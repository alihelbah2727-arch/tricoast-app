import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { GitBranch, Loader2, Paperclip, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

export default function AddAddonDialog({ open, onOpenChange, parentQuote, onSaved }) {
  const [quoteNumber, setQuoteNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [fileName, setFileName] = useState('');
  const [fileUrl, setFileUrl] = useState('');

  useEffect(() => {
    if (open) {
      setQuoteNumber('');
      setAmount('');
      setDescription('');
      setFileName('');
      setFileUrl('');
    }
  }, [open]);

  const handleFileUpload = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setFileName(file.name);
      setFileUrl(file_url);
      toast.success('File attached');
    } catch (e) {
      toast.error('Failed to upload file: ' + (e?.message || 'Unknown error'));
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    if (!quoteNumber.trim()) { toast.error('Add-on quote number is required'); return; }
    const parsedAmount = parseFloat(amount);
    if (!parsedAmount || parsedAmount <= 0) { toast.error('Enter a valid amount'); return; }
    setSaving(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      // Inherit district/store/region from the real parent so the add-on shows up
      // in the same scheduling district as its parent job.
      const parent = await base44.entities.Quote.get(parentQuote.id);
      const newQuote = await base44.entities.Quote.create({
        parent_quote_id: parentQuote.id,
        district: parent?.district || '',
        store_number: parent?.store_number || '',
        store_name: parent?.store_name || '',
        region: parent?.region || '',
        quote_number: quoteNumber.trim(),
        customer_name: parentQuote.customerName,
        customer_email: parentQuote.customerEmail || '',
        customer_phone: parentQuote.customerPhone || '',
        sales_rep_name: parentQuote.salesRepName !== '—' ? parentQuote.salesRepName : '',
        sales_rep_email: parentQuote.salesRepEmail || '',
        renovation_type: description.trim() || 'Add-on',
        total: parsedAmount,
        subtotal: parsedAmount,
        status: 'Sold',
        sold_date: today,
        quote_date: today,
        is_active: true,
      });
      if (fileUrl && newQuote?.id) {
        await base44.entities.QuoteAttachment.create({
          quote_id: newQuote.id,
          file_name: fileName,
          file_url: fileUrl,
          attachment_type: 'Other',
        });
      }
      toast.success('Add-on contract added');
      onSaved?.();
      onOpenChange(false);
    } catch (e) {
      toast.error('Failed to add add-on: ' + (e?.message || 'Unknown error'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !saving) onOpenChange(false); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base text-purple-700">
            <GitBranch className="w-4 h-4" />
            Add Add-on Contract — {parentQuote?.customerName}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-1">
          <p className="text-sm text-muted-foreground">
            Manually link an add-on contract to parent quote{' '}
            <span className="font-mono font-medium text-foreground">{parentQuote?.quoteNumber}</span>.
            This creates a sold add-on record so it shows in the payment summary.
          </p>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Add-on Quote Number <span className="text-red-500">*</span></Label>
            <Input
              value={quoteNumber}
              onChange={e => setQuoteNumber(e.target.value)}
              placeholder="e.g. HD-ADDON-001"
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Add-on Amount <span className="text-red-500">*</span></Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              placeholder="e.g. 1500.00"
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Description (optional)</Label>
            <Input
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="e.g. Extra tile work, shower upgrade..."
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Attachment (optional)</Label>
            {fileUrl ? (
              <div className="flex items-center gap-2 px-3 py-2 rounded-md border border-input bg-muted/30">
                <Paperclip className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                <span className="text-xs text-foreground truncate flex-1">{fileName}</span>
                <button
                  onClick={() => { setFileName(''); setFileUrl(''); }}
                  className="text-muted-foreground hover:text-red-600 transition-colors"
                  title="Remove attachment"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <label className="flex items-center gap-2 px-3 py-2 rounded-md border border-dashed border-input bg-muted/20 hover:bg-muted/40 cursor-pointer transition-colors">
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 text-muted-foreground animate-spin" />
                ) : (
                  <Paperclip className="w-3.5 h-3.5 text-muted-foreground" />
                )}
                <span className="text-xs text-muted-foreground">
                  {uploading ? 'Uploading...' : 'Attach contract document'}
                </span>
                <input
                  type="file"
                  className="hidden"
                  onChange={e => { const f = e.target.files?.[0]; if (f) handleFileUpload(f); e.target.value = ''; }}
                />
              </label>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" disabled={saving} onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button size="sm" disabled={saving} onClick={handleSave}>
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : <GitBranch className="w-3.5 h-3.5 mr-1.5" />}
            {saving ? 'Saving...' : 'Add Add-on'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}