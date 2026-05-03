import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Send } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

export default function SendScopeDialog({ open, onOpenChange, trade, quoteId, contractors }) {
  const [sending, setSending] = useState(false);
  const [recipientType, setRecipientType] = useState('contractor'); // 'contractor' or 'manual'
  const [selectedContractorId, setSelectedContractorId] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [showPrices, setShowPrices] = useState(true);
  const [showMgmtFee, setShowMgmtFee] = useState(true);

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
      const response = await base44.functions.invoke('sendScopePDF', {
        quoteId,
        trade,
        toEmail,
        showPrices,
        showMgmtFee,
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
      setShowPrices(true);
      setShowMgmtFee(true);
    }
    onOpenChange(newOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Send {trade} Scope of Work</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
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

          {/* Financial Visibility Options */}
          <div className="bg-muted/30 rounded-lg p-3 space-y-2.5 border border-border/50">
            <p className="text-xs font-semibold text-foreground">Financial Details</p>

            <div className="flex items-center gap-2.5">
              <Checkbox
                id="showPrices"
                checked={showPrices}
                onCheckedChange={setShowPrices}
              />
              <Label htmlFor="showPrices" className="text-xs text-muted-foreground cursor-pointer">
                Show unit prices & totals
              </Label>
            </div>

            <div className="flex items-center gap-2.5">
              <Checkbox
                id="showMgmtFee"
                checked={showMgmtFee}
                onCheckedChange={setShowMgmtFee}
              />
              <Label htmlFor="showMgmtFee" className="text-xs text-muted-foreground cursor-pointer">
                Show management fee
              </Label>
            </div>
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