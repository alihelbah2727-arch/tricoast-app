import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { X, Plus, Loader2, Eye, EyeOff, Paperclip } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Checkbox } from '@/components/ui/checkbox';

const DEFAULT_VERBIAGE = {
  quote: {
    generated: `Dear {customerName},

Thank you again for taking the time to meet with me regarding your renovation project.

Attached is your detailed quote for review. It outlines the scope of work, estimated materials, timelines, and total project cost.

Please take your time reviewing everything and let me know if you have any questions. I'd be happy to schedule a quick call to walk through the proposal, discuss options, or adjust the scope if needed.

About the Quote
Where noted, I have included allowances for finishing materials. These are budget estimates built into the project total:

If your final selections exceed the allowance, you simply pay the difference.
If selections come in under allowance, you receive a credit.
Materials can be sourced through Home Depot or other suppliers depending on your preferences and project requirements.

Why Work With Us?

Renovations backed by Home Depot's warranty program
Work completed by licensed and experienced trades
Insurance and covered by WCB

If helpful, I'd also be glad to assist with material selection and showroom visits to help finalize the design details.

Financing Options Available Through Home Depot

Credit Card – No interest if paid in full within 12 months
Home Depot Credit Services

Project Loan – 0% interest for 3 months, up to $50,000 on approved credit
Home Depot Project Loan

Once you're ready to move forward, I'll guide you through the next steps to get your project scheduled.

I look forward to hearing your feedback on the proposal.

{salesRepName}
Tri Coast Renovations`,
    custom: '',
  },
  contract: {
    generated: `Great speaking with you about your renovation project.

I've attached your Home Depot contract, which reflects the details from your approved quote.

To move forward and secure your place in our upcoming schedule, please complete the following:

Review the contract
Page 1: Sign and date
Page 2: Initial and date
Email the signed copy back to me

Payment Schedule

40% deposit at contract signing
40% payment at project start
20% final payment upon completion

Once I receive the signed contract, I'll reach out to process the deposit and confirm your project start window.

If you'd like to review anything together before signing, feel free to call me anytime.

Looking forward to getting your renovation underway.

{salesRepName}
Tri Coast Renovations`,
    custom: '',
  },
};

export default function SendEmailDialog({ open, onClose, onSend, sending, title, primaryEmail, type = 'quote', quoteData = {}, attachments = [] }) {
  const [extraEmails, setExtraEmails] = useState([]);
  const [newEmail, setNewEmail] = useState('');
  const [verbiageType, setVerbiageType] = useState('generated');
  const [customVerbiage, setCustomVerbiage] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [selectedAttachments, setSelectedAttachments] = useState([]);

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

  const toggleAttachment = (att) => {
    setSelectedAttachments(prev =>
      prev.some(a => a.file_url === att.file_url)
        ? prev.filter(a => a.file_url !== att.file_url)
        : [...prev, att]
    );
  };

  const handleSend = () => {
    onSend([primaryEmail, ...extraEmails].filter(Boolean), getCurrentVerbiage(), selectedAttachments);
  };

  const handleClose = () => {
    setExtraEmails([]);
    setNewEmail('');
    setVerbiageType('generated');
    setCustomVerbiage('');
    setShowPreview(false);
    setSelectedAttachments([]);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="recipients" className="w-full">
          <TabsList className={`grid w-full ${attachments.length > 0 ? 'grid-cols-3' : 'grid-cols-2'}`}>
            <TabsTrigger value="recipients">Recipients</TabsTrigger>
            <TabsTrigger value="verbiage">Message</TabsTrigger>
            {attachments.length > 0 && <TabsTrigger value="attachments">Attachments {selectedAttachments.length > 0 && `(${selectedAttachments.length})`}</TabsTrigger>}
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

          {attachments.length > 0 && (
            <TabsContent value="attachments" className="space-y-3 py-2">
              <Label className="text-xs text-muted-foreground block">Select attachments to include in the email</Label>
              <div className="space-y-2">
                {attachments.map((att, i) => (
                  <div key={i} className="flex items-center gap-3 p-3 rounded-lg border bg-muted/20 hover:bg-muted/40 cursor-pointer" onClick={() => toggleAttachment(att)}>
                    <Checkbox
                      checked={selectedAttachments.some(a => a.file_url === att.file_url)}
                      onCheckedChange={() => toggleAttachment(att)}
                      onClick={e => e.stopPropagation()}
                    />
                    <Paperclip className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span className="text-sm flex-1 truncate">{att.file_name}</span>
                  </div>
                ))}
              </div>
            </TabsContent>
          )}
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