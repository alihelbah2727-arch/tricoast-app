import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { X, Plus, Loader2, Eye, EyeOff } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const DEFAULT_VERBIAGE = {
  quote: {
    generated: `Dear {customerName},

Thank you for considering Tri Coast Renovations. Please find your quote details below.

Quote Number: {quoteNumber}
Renovation Type: {renovationType}
Total: {total}

Please reach out to your consultant {salesRepName} ({salesRepEmail}) if you have any questions.

Best regards,
Tri Coast Renovations`,
    custom: '',
  },
  contract: {
    generated: `Dear {customerName},

Please review and sign your renovation contract below. To sign, reply to this email with "I agree to the terms and conditions of Quote {quoteNumber}" along with your full name and date, or contact your consultant to arrange an in-person signature.

Best regards,
{salesRepName}
Tri Coast Renovations`,
    custom: '',
  },
};

export default function SendEmailDialog({ open, onClose, onSend, sending, title, primaryEmail, type = 'quote', quoteData = {} }) {
  const [extraEmails, setExtraEmails] = useState([]);
  const [newEmail, setNewEmail] = useState('');
  const [verbiageType, setVerbiageType] = useState('generated');
  const [customVerbiage, setCustomVerbiage] = useState('');
  const [showPreview, setShowPreview] = useState(false);

  const addEmail = () => {
    const trimmed = newEmail.trim();
    if (trimmed && !extraEmails.includes(trimmed)) {
      setExtraEmails(prev => [...prev, trimmed]);
    }
    setNewEmail('');
  };

  const removeEmail = (email) => {
    setExtraEmails(prev => prev.filter(e => e !== email));
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addEmail(); }
  };

  const getGeneratedVerbiage = () => {
    const verbiage = DEFAULT_VERBIAGE[type]?.generated || '';
    return verbiage
      .replace('{customerName}', quoteData.customer_name || 'Customer')
      .replace('{quoteNumber}', quoteData.quote_number || '#')
      .replace('{renovationType}', quoteData.renovation_type || '')
      .replace('{total}', quoteData.total ? `$${quoteData.total.toFixed(2)}` : '')
      .replace('{salesRepName}', quoteData.sales_rep_name || 'Your Consultant')
      .replace('{salesRepEmail}', quoteData.sales_rep_email || '');
  };

  const getCurrentVerbiage = () => {
    return verbiageType === 'generated' ? getGeneratedVerbiage() : customVerbiage;
  };

  const handleSend = () => {
    onSend([primaryEmail, ...extraEmails].filter(Boolean), getCurrentVerbiage());
  };

  const handleClose = () => {
    setExtraEmails([]);
    setNewEmail('');
    setVerbiageType('generated');
    setCustomVerbiage('');
    setShowPreview(false);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="recipients" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="recipients">Recipients</TabsTrigger>
            <TabsTrigger value="verbiage">Message</TabsTrigger>
          </TabsList>

          <TabsContent value="recipients" className="space-y-4 py-2">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Primary Recipient</Label>
              <div className="h-9 flex items-center px-3 rounded-md border border-input bg-muted/40 text-sm text-muted-foreground">
                {primaryEmail || '—'}
              </div>
            </div>

            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Additional Recipients</Label>
              <div className="flex gap-2">
                <Input
                  type="email"
                  placeholder="Add email address..."
                  value={newEmail}
                  onChange={e => setNewEmail(e.target.value)}
                  onKeyDown={handleKeyDown}
                  className="flex-1"
                />
                <Button variant="outline" size="icon" onClick={addEmail} type="button">
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
              {extraEmails.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {extraEmails.map(email => (
                    <span key={email} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-muted text-sm">
                      {email}
                      <button onClick={() => removeEmail(email)} className="text-muted-foreground hover:text-foreground">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="verbiage" className="space-y-4 py-2">
            <div>
              <Label className="text-xs text-muted-foreground mb-2 block">Message Type</Label>
              <div className="flex gap-2">
                <Button
                  variant={verbiageType === 'generated' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setVerbiageType('generated')}
                  className="flex-1"
                >
                  Generated
                </Button>
                <Button
                  variant={verbiageType === 'custom' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setVerbiageType('custom')}
                  className="flex-1"
                >
                  Custom
                </Button>
              </div>
            </div>

            {verbiageType === 'custom' && (
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Custom Message</Label>
                <textarea
                  className="w-full h-40 px-3 py-2 rounded-md border border-input bg-transparent text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
                  placeholder="Enter your custom message..."
                  value={customVerbiage}
                  onChange={e => setCustomVerbiage(e.target.value)}
                />
              </div>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowPreview(!showPreview)}
              className="w-full gap-2"
            >
              {showPreview ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              {showPreview ? 'Hide' : 'Show'} Preview
            </Button>

            {showPreview && (
              <div className="bg-muted/30 rounded-lg p-3 border border-border/50 max-h-48 overflow-y-auto">
                <p className="text-xs font-semibold text-foreground mb-2">Preview:</p>
                <p className="text-xs whitespace-pre-wrap text-muted-foreground">{getCurrentVerbiage()}</p>
              </div>
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>Cancel</Button>
          <Button onClick={handleSend} disabled={sending || !primaryEmail || (verbiageType === 'custom' && !customVerbiage.trim())}>
            {sending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
            {sending ? 'Sending...' : 'Send'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}