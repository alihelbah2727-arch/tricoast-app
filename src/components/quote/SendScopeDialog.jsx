import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Send, ImageIcon, FileText } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

export default function SendScopeDialog({ open, onOpenChange, trade, quoteId, contractors, getScopeHtml }) {
  const [sending, setSending] = useState(false);
  const [recipientType, setRecipientType] = useState('contractor'); // 'contractor' or 'manual'
  const [selectedContractorId, setSelectedContractorId] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [priceMode, setPriceMode] = useState('full'); // 'full' | 'mgmt_only' | 'none'
  const [hideMgmtFeeFromItems, setHideMgmtFeeFromItems] = useState(false);
  const [attachQuotePdf, setAttachQuotePdf] = useState(false);
  const [selectedAttachmentIds, setSelectedAttachmentIds] = useState(new Set());

  const { data: attachments = [] } = useQuery({
    queryKey: ['attachments', quoteId],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: quoteId }),
    enabled: !!quoteId && open,
  });

  const photoAttachments = attachments.filter(a => a.attachment_type === 'Photo' || a.attachment_type === 'Drawing');

  const toggleAttachment = (id) => {
    setSelectedAttachmentIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const tradeContractors = contractors.filter(c => c.trade === trade || c.trade === 'All');
  const selectedContractor = tradeContractors.find(c => c.id === selectedContractorId);

  const handleSend = async () => {
    const toEmail = recipientType === 'contractor' ? selectedContractor?.email : manualEmail;

    if (!toEmail || !toEmail.includes('@')) {
      toast.error('Please provide a valid email address');
      return;
    }

    setSending(true);
    try {
      const selectedUrls = attachments
        .filter(a => selectedAttachmentIds.has(a.id))
        .map(a => ({ url: a.file_url, name: a.file_name, type: a.file_type || 'image/jpeg' }));

      const htmlContent = getScopeHtml({
        showPrices: priceMode === 'full',
        showMgmtFeeOnly: priceMode === 'mgmt_only',
        showMgmtFee: priceMode !== 'none',
        hideMgmtFeeFromItems,
      });

      const response = await base44.functions.invoke('sendScopePDF', {
        quoteId,
        trade,
        toEmail,
        attachQuotePdf,
        photoAttachments: selectedUrls,
        htmlContent,
      });

      if (response.data.success) {
        toast.success(`Scope sent to ${toEmail}`);
        onOpenChange(false);
      } else {
        toast.error(response.data.error || 'Failed to send scope');
      }
    } catch (error) {
      toast.error('Failed to send scope');
      console.error(error);
    } finally {
      setSending(false);
    }
  };

  const handleOpenChange = (newOpen) => {
    if (!newOpen) {
      setRecipientType('contractor');
      setSelectedContractorId('');
      setManualEmail('');
      setPriceMode('full');
      setHideMgmtFeeFromItems(false);
      setAttachQuotePdf(false);
      setSelectedAttachmentIds(new Set());
    }
    onOpenChange(newOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md flex flex-col max-h-[85vh]">
        <DialogHeader>
          <DialogTitle>Send {trade} Scope of Work</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 overflow-y-auto flex-1 pr-1">
          {/* Recipient Selection */}
          <div>
            <Label className="text-xs text-muted-foreground mb-2 block">Send to</Label>
            <Select value={recipientType} onValueChange={setRecipientType}>
              <SelectTrigger className="h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="contractor">Assigned Contractor</SelectItem>
                <SelectItem value="manual">Manual Email</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Contractor Selection */}
          {recipientType === 'contractor' && (
            <div>
              <Label className="text-xs text-muted-foreground mb-2 block">Contractor</Label>
              {tradeContractors.length === 0 ? (
                <div className="text-sm text-muted-foreground p-3 bg-muted/30 rounded-md">
                  No contractors assigned for {trade}
                </div>
              ) : (
                <Select value={selectedContractorId} onValueChange={setSelectedContractorId}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Select contractor" />
                  </SelectTrigger>
                  <SelectContent>
                    {tradeContractors.map(c => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name} ({c.email})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}

          {/* Manual Email */}
          {recipientType === 'manual' && (
            <div>
              <Label className="text-xs text-muted-foreground mb-2 block">Email Address</Label>
              <Input
                type="email"
                value={manualEmail}
                onChange={e => setManualEmail(e.target.value)}
                placeholder="contractor@example.com"
                className="h-9 text-sm"
              />
            </div>
          )}

          {/* Photo Attachments */}
          {photoAttachments.length > 0 && (
            <div className="bg-muted/30 rounded-lg p-3 space-y-2 border border-border/50">
              <p className="text-xs font-semibold text-foreground">Attach Photos / Drawings</p>
              <div className="grid grid-cols-2 gap-2">
                {photoAttachments.map(att => {
                  const isImage = att.file_type?.startsWith('image/');
                  const checked = selectedAttachmentIds.has(att.id);
                  return (
                    <div
                      key={att.id}
                      onClick={() => toggleAttachment(att.id)}
                      className={`relative cursor-pointer rounded-lg border-2 overflow-hidden transition-all ${checked ? 'border-primary' : 'border-border'}`}
                    >
                      {isImage ? (
                        <img src={att.file_url} alt={att.file_name} className="w-full h-20 object-cover" />
                      ) : (
                        <div className="w-full h-20 bg-muted flex items-center justify-center">
                          <FileText className="w-6 h-6 text-muted-foreground" />
                        </div>
                      )}
                      <div className={`absolute inset-0 transition-colors ${checked ? 'bg-primary/10' : ''}`} />
                      <div className="absolute top-1.5 left-1.5">
                        <Checkbox checked={checked} onCheckedChange={() => toggleAttachment(att.id)} onClick={e => e.stopPropagation()} />
                      </div>
                      <div className="px-2 py-1 bg-background/90 text-xs truncate">{att.file_name}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Financial Visibility Options */}
          <div className="bg-muted/30 rounded-lg p-3 space-y-2 border border-border/50">
            <p className="text-xs font-semibold text-foreground">Financial Details</p>
            {[
              { value: 'full', label: 'Show all prices & totals' },
              { value: 'mgmt_only', label: 'Show management fee only' },
              { value: 'none', label: 'Hide all financial details' },
            ].map(opt => (
              <label key={opt.value} className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="radio"
                  name="priceMode"
                  value={opt.value}
                  checked={priceMode === opt.value}
                  onChange={() => setPriceMode(opt.value)}
                  className="accent-primary"
                />
                <span className="text-xs text-muted-foreground">{opt.label}</span>
              </label>
            ))}
          </div>

          {/* Hide MGMT fee from items */}
          {priceMode === 'full' && (
            <div className="flex items-center gap-2.5">
              <Checkbox
                id="hideMgmtFeeFromItems"
                checked={hideMgmtFeeFromItems}
                onCheckedChange={setHideMgmtFeeFromItems}
              />
              <Label htmlFor="hideMgmtFeeFromItems" className="text-xs text-muted-foreground cursor-pointer">
                Hide MGMT fee from individual items
              </Label>
            </div>
          )}

          {/* Attach Quote PDF */}
          <div className="flex items-center gap-2.5">
            <Checkbox
              id="attachQuotePdf"
              checked={attachQuotePdf}
              onCheckedChange={setAttachQuotePdf}
            />
            <Label htmlFor="attachQuotePdf" className="text-xs text-muted-foreground cursor-pointer">
              Attach Quote PDF <span className="text-muted-foreground/60">(without totals)</span>
            </Label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleSend}
            disabled={
              sending ||
              (recipientType === 'contractor' && !selectedContractorId) ||
              (recipientType === 'manual' && !manualEmail)
            }
            className="gap-2"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sending ? 'Sending...' : 'Send Scope'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}