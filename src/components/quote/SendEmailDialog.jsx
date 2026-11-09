import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { X, Plus, Loader2, Paperclip, RotateCcw, Mail, FileText } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/lib/AuthContext';
import { base44 } from '@/api/base44Client';
import SignatureManagerDialog from '@/components/settings/SignatureManagerDialog';
import EmailToInput from '@/components/ui/EmailToInput';
import { useRecentToEmails } from '@/lib/useRecentToEmails';
import HideMaterialPricingToggle from '@/components/quote/HideMaterialPricingToggle';

// Auto-attached to quote-link emails by default; recipients can uncheck it in the Attachments tab.
const BRAND_GUIDE_ATTACHMENT = {
  file_name: 'TriCoast Renovations Brand Guide.pdf',
  file_url: 'https://media.base44.com/files/public/69ebcaa8425be0da00726f40/d99851e64_TricoastBrandGuide_compressed.pdf',
};

// Used instead of the default brand guide for quotes from Western regions.
const WEST_BRAND_GUIDE_ATTACHMENT = {
  file_name: 'TriCoast Renovations Profile.pdf',
  file_url: 'https://media.base44.com/files/public/69ebcaa8425be0da00726f40/08bf977cc_West-TriCoastProfile1_compressed.pdf',
};

const WEST_REGIONS = ['British Columbia', 'Alberta', 'Calgary', 'Edmonton'];
const isWestRegion = (region) => WEST_REGIONS.includes(region);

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

Please Scroll through the contract, once reviewed you can confirm and sign at the bottom.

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
  materials: {
    generated: `Hi {customerName},

Here is the finish material list for your renovation project (Quote {quoteNumber}).

Please review the attached list and let me know:
• Any selections you'd like to make (colours, styles, finishes)
• Any items you'd like to swap or remove
• Any questions about the allowances

If your selections come in above or below the listed allowance, you simply pay the difference or receive a credit.

Reply to this email or call me anytime — I'm happy to walk through it with you.

{salesRepName}
Tri Coast Renovations`,
    custom: '',
  },
  payment_verified: {
    generated: `Thank you for choosing TriCoast Renovations for your project. We're excited to partner with you and help bring your renovation vision to life.

Your initial 40% deposit has been successfully submitted to The Home Depot. The TriCoast Renovations team will be confirming and scheduling your project start date. Projects begin within 6-8 weeks from the time we have a finalized finish materials list and we'll keep you updated as we finalize the schedule.

If you're still working with your sales representative to finalize your finish material selections, completing this step as soon as possible is imperative to avoid any delays.

Attached is a letter with helpful information and FAQs about your Home Depot renovation. If you have any questions along the way, we're here to help—please feel free to reach out to your project coordinator Lori who is copied on this email by email or at the phone number below.

Thank you for the opportunity to help bring your renovation vision to life. As The Home Depot's trusted National Home Renovator, you can feel confident that we'll deliver an experience and result that exceeds your expectations.

{salesRepName}
Tri Coast Renovations`,
    custom: '',
  },
};

export default function SendEmailDialog({ open, onClose, onSend, sending, title, primaryEmail, type = 'quote', quoteData = {}, attachments = [], materials = [], onOpenInOutlook, openingInOutlook, onPreviewContract }) {
  const { user } = useAuth();
  const { recent: recentTo, record: recordTo } = useRecentToEmails();
  const [editablePrimaryEmail, setEditablePrimaryEmail] = useState(primaryEmail || '');
  const [extraEmails, setExtraEmails] = useState([]);
  const [ccEmails, setCcEmails] = useState([]);
  const [newCcEmail, setNewCcEmail] = useState('');
  const [message, setMessage] = useState('');
  const [selectedAttachments, setSelectedAttachments] = useState([]);
  const [uploadedAttachments, setUploadedAttachments] = useState([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = React.useRef(null);
  const [sendSms, setSendSms] = useState(false);
  const [smsPhone, setSmsPhone] = useState('');
  const [extraSmsPhones, setExtraSmsPhones] = useState([]);
  const [newSmsPhone, setNewSmsPhone] = useState('');
  // Quote sends only: hide material allowance / unit prices from the customer.
  const [hideMaterialPricing, setHideMaterialPricing] = useState(false);

  useEffect(() => {
    setEditablePrimaryEmail(primaryEmail || '');
  }, [primaryEmail]);

  // Pre-fill the SMS number from the customer's phone on the quote
  useEffect(() => {
    if (open) {
      setSmsPhone(quoteData.customer_phone || '');
    }
  }, [open, quoteData.customer_phone]);

  // Pre-fill the CC with the logged-in sending user so they always receive a copy
  useEffect(() => {
    if (open && user?.email) {
      setCcEmails((prev) => (prev.length ? prev : [user.email]));
    }
  }, [open, user?.email]);

  // Auto-attach the brand guide to quote-link emails; recipient can unselect it in Attachments.
  // Western-region quotes (BC, Alberta, Calgary, Edmonton) get the West profile guide instead.
  const activeBrandGuide = isWestRegion(quoteData.region) ? WEST_BRAND_GUIDE_ATTACHMENT : BRAND_GUIDE_ATTACHMENT;
  useEffect(() => {
    if (open && type === 'quote') {
      setSelectedAttachments((prev) =>
        prev.some(a => a.file_url === activeBrandGuide.file_url) ? prev : [...prev, activeBrandGuide]
      );
    }
  }, [open, type, activeBrandGuide.file_url]);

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

  // Initialize message with generated verbiage when dialog opens
  useEffect(() => {
    if (open) {
      setMessage(getGeneratedVerbiage());
    }
  }, [open, type, JSON.stringify(quoteData)]);

  const addCcEmail = () => {
    const trimmed = newCcEmail.trim();
    if (trimmed && !ccEmails.includes(trimmed)) {
      setCcEmails(prev => [...prev, trimmed]);
    }
    setNewCcEmail('');
  };

  const removeCcEmail = (email) => {
    setCcEmails(prev => prev.filter(e => e !== email));
  };

  const addSmsPhone = () => {
    const trimmed = newSmsPhone.trim();
    if (trimmed && !extraSmsPhones.includes(trimmed)) {
      setExtraSmsPhones(prev => [...prev, trimmed]);
    }
    setNewSmsPhone('');
  };

  const removeSmsPhone = (p) => {
    setExtraSmsPhones(prev => prev.filter(x => x !== p));
  };

  const handleCcKeyDown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addCcEmail(); }
  };

  const allAttachments = type === 'quote'
    ? [activeBrandGuide, ...attachments, ...uploadedAttachments]
    : [...attachments, ...uploadedAttachments];

  const toggleAttachment = (att) => {
    setSelectedAttachments(prev =>
      prev.some(a => a.file_url === att.file_url)
        ? prev.filter(a => a.file_url !== att.file_url)
        : [...prev, att]
    );
  };

  const handleFileUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploading(true);
    try {
      const uploaded = [];
      for (const file of files) {
        const { file_url } = await base44.integrations.Core.UploadPublicFile({ file });
        uploaded.push({ file_name: file.name, file_url });
      }
      setUploadedAttachments(prev => [...prev, ...uploaded]);
      setSelectedAttachments(prev => [...prev, ...uploaded]);
    } catch (err) {
      console.error('Upload failed', err);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removeUploadedAttachment = (att) => {
    setUploadedAttachments(prev => prev.filter(a => a.file_url !== att.file_url));
    setSelectedAttachments(prev => prev.filter(a => a.file_url !== att.file_url));
  };

  const handleSend = () => {
    const allRecipients = [editablePrimaryEmail, ...extraEmails].filter(Boolean);
    recordTo(allRecipients);
    onSend(allRecipients, message, selectedAttachments, ccEmails.filter(Boolean), { sendSms, smsPhones: [smsPhone.trim(), ...extraSmsPhones].filter(Boolean) }, { hideMaterialPricing: type === 'quote' && hideMaterialPricing });
  };

  const handleOpenInOutlook = () => {
    if (onOpenInOutlook) {
      const allRecipients = [editablePrimaryEmail, ...extraEmails].filter(Boolean);
      recordTo(allRecipients);
      onOpenInOutlook(allRecipients, message, selectedAttachments, ccEmails.filter(Boolean), { hideMaterialPricing: type === 'quote' && hideMaterialPricing });
    }
  };

  const handleClose = () => {
    setEditablePrimaryEmail(primaryEmail || '');
    setExtraEmails([]);
    setNewCcEmail('');
    setMessage('');
    setSelectedAttachments([]);
    setUploadedAttachments([]);
    setSendSms(false);
    setSmsPhone('');
    setExtraSmsPhones([]);
    setNewSmsPhone('');
    setHideMaterialPricing(false);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="recipients" className="w-full">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="recipients">Recipients</TabsTrigger>
            <TabsTrigger value="verbiage">Message</TabsTrigger>
            <TabsTrigger value="attachments">Attachments {selectedAttachments.length > 0 && `(${selectedAttachments.length})`}</TabsTrigger>
          </TabsList>

          {type === 'quote' && (
            <div className="pt-3">
              <HideMaterialPricingToggle
                hideMaterialPricing={hideMaterialPricing}
                onChange={setHideMaterialPricing}
                materials={materials}
              />
            </div>
          )}

          <TabsContent value="recipients" className="space-y-4 py-2">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Primary Recipient</Label>
              <EmailToInput
                multiple={false}
                value={editablePrimaryEmail}
                onChange={setEditablePrimaryEmail}
                recent={recentTo}
                placeholder="customer@example.com"
                inputClassName="h-9 text-sm"
              />
            </div>

            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Additional Recipients</Label>
              <EmailToInput
                multiple
                value={extraEmails}
                onChange={setExtraEmails}
                recent={recentTo}
                placeholder="Add email address..."
                chipTone="muted"
              />
            </div>

            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">CC</Label>
              <div className="flex gap-2">
                <Input
                  type="email"
                  placeholder="Add CC email address..."
                  value={newCcEmail}
                  onChange={e => setNewCcEmail(e.target.value)}
                  onKeyDown={handleCcKeyDown}
                  className="flex-1"
                />
                <Button variant="outline" size="icon" onClick={addCcEmail} type="button">
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
              {ccEmails.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {ccEmails.map(email => (
                    <span key={email} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 text-sm">
                      {email}
                      <button onClick={() => removeCcEmail(email)} className="text-blue-400 hover:text-blue-700">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Label className="text-sm font-medium">Also send via text message (SMS)</Label>
                  <Switch checked={sendSms} onCheckedChange={setSendSms} />
                </div>
                <span className="text-[11px] text-muted-foreground">via Twilio</span>
              </div>
              {sendSms && (
                <div className="space-y-2">
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">Mobile number to text</Label>
                    <Input
                      type="tel"
                      value={smsPhone}
                      onChange={e => setSmsPhone(e.target.value)}
                      placeholder="+1 555 123 4567"
                      className="h-9 text-sm"
                    />
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">Additional numbers</Label>
                    <div className="flex gap-2">
                      <Input
                        type="tel"
                        placeholder="Add another number..."
                        value={newSmsPhone}
                        onChange={e => setNewSmsPhone(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSmsPhone(); } }}
                        className="flex-1"
                      />
                      <Button variant="outline" size="icon" onClick={addSmsPhone} type="button">
                        <Plus className="w-4 h-4" />
                      </Button>
                    </div>
                    {extraSmsPhones.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-2">
                        {extraSmsPhones.map(p => (
                          <span key={p} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-muted text-sm">
                            {p}
                            <button onClick={() => removeSmsPhone(p)} className="text-muted-foreground hover:text-foreground">
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="text-[11px] text-muted-foreground mt-1">A short text {type === 'materials' ? 'with a link to view their material list' : `with the ${type === 'contract' ? 'contract signing' : 'quote'} link`} will be sent from your Tri Coast Twilio number to each number above.</p>
                  </div>
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="verbiage" className="space-y-3 py-2">
            <Label className="text-xs text-muted-foreground block">Edit the message before sending</Label>
            <div className="flex items-center justify-end mb-1">
              <SignatureManagerDialog onInsert={({ plainText }) => {
                setMessage((prev) => prev && prev.includes(plainText)
                  ? prev
                  : (prev ? prev + (prev.endsWith('\n') ? '\n' : '\n\n') + plainText : plainText));
              }} />
            </div>
            <textarea
              className="w-full h-64 px-3 py-2 rounded-md border border-input bg-transparent text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring resize-none"
              value={message}
              onChange={e => setMessage(e.target.value)}
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setMessage(getGeneratedVerbiage())}
              className="text-xs text-muted-foreground h-7 px-2"
            >
              Reset to default
            </Button>
            <p className="text-[11px] text-muted-foreground mt-1">Your saved email signature is automatically added to the bottom of this email when it's sent.</p>
          </TabsContent>

          <TabsContent value="attachments" className="space-y-3 py-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs text-muted-foreground block">Select attachments to include in the email</Label>
              <Button
                variant="outline"
                size="sm"
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploading ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Plus className="w-4 h-4 mr-1.5" />}
                {uploading ? 'Uploading...' : 'Upload file'}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={handleFileUpload}
              />
            </div>
            {allAttachments.length === 0 ? (
              <div className="text-center py-8 text-sm text-muted-foreground border border-dashed rounded-lg">
                No attachments yet. Upload a file above to include it in this email.
              </div>
            ) : (
              <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
                {allAttachments.map((att, i) => {
                  const isUploaded = uploadedAttachments.some(a => a.file_url === att.file_url);
                  return (
                    <div key={i} className="flex items-center gap-3 p-3 rounded-lg border bg-muted/20 hover:bg-muted/40 cursor-pointer" onClick={() => toggleAttachment(att)}>
                      <Checkbox
                        checked={selectedAttachments.some(a => a.file_url === att.file_url)}
                        onCheckedChange={() => toggleAttachment(att)}
                        onClick={e => e.stopPropagation()}
                      />
                      <Paperclip className="w-4 h-4 text-muted-foreground shrink-0" />
                      <span className="text-sm flex-1 truncate">{att.file_name}</span>
                      {isUploaded && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); removeUploadedAttachment(att); }}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter className="sm:justify-between">
          {onPreviewContract ? (
            <Button variant="outline" onClick={onPreviewContract} type="button" className="gap-2">
              <FileText className="w-4 h-4" /> Preview Contract
            </Button>
          ) : <span />}
          <div className="flex gap-2">
            <Button variant="outline" onClick={handleClose}>Cancel</Button>
            <Button onClick={handleSend} disabled={sending || openingInOutlook || (!editablePrimaryEmail && extraEmails.length === 0) || !message.trim() || (sendSms && !smsPhone.trim() && extraSmsPhones.length === 0)}>
              {sending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              {sending ? 'Sending...' : 'Send'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}