import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Loader2, Building2, UserCircle, ShieldCheck, Mail, ChevronRight, ChevronLeft, Check, Send } from 'lucide-react';

const TRADES = ['Plumbing', 'Electrical', 'HVAC', 'General', 'Tile', 'Carpentry', 'Multiple'];

// Required credentials by trade
const TRADE_REQUIRED_DOCS = {
  Plumbing:    ['Plumbing License', 'Liability Insurance', 'WSIB/WCB', 'HST Registration'],
  Electrical:  ['Electrical License', 'Liability Insurance', 'WSIB/WCB', 'HST Registration'],
  HVAC:        ['HVAC License', 'Liability Insurance', 'WSIB/WCB', 'HST Registration'],
  General:     ['Liability Insurance', 'WSIB/WCB', 'Business License', 'HST Registration'],
  Tile:        ['Liability Insurance', 'WSIB/WCB', 'HST Registration'],
  Carpentry:   ['Liability Insurance', 'WSIB/WCB', 'HST Registration'],
  Multiple:    ['Liability Insurance', 'WSIB/WCB', 'Business License', 'HST Registration'],
};

const STEPS = [
  { id: 1, label: 'Company Profile', icon: Building2 },
  { id: 2, label: 'Required Docs',   icon: ShieldCheck },
  { id: 3, label: 'Add Installer',   icon: UserCircle },
  { id: 4, label: 'Welcome Email',   icon: Mail },
];

const EMPTY_VENDOR = { name: '', trade: '', contact_person: '', email: '', phone: '', address: '', region: '', notes: '' };
const EMPTY_INSTALLER = { name: '', trade: '', email: '', phone: '', notes: '' };

export default function VendorOnboardingWizard({ open, onClose, onComplete }) {
  const [step, setStep] = useState(1);
  const [vendor, setVendor] = useState(EMPTY_VENDOR);
  const [requiredDocs, setRequiredDocs] = useState([]);
  const [installer, setInstaller] = useState(EMPTY_INSTALLER);
  const [skipInstaller, setSkipInstaller] = useState(false);
  const [sendWelcome, setSendWelcome] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!open) { setStep(1); setVendor(EMPTY_VENDOR); setInstaller(EMPTY_INSTALLER); setSkipInstaller(false); setSendWelcome(true); }
  }, [open]);

  // Update required docs when trade changes
  useEffect(() => {
    if (vendor.trade) setRequiredDocs(TRADE_REQUIRED_DOCS[vendor.trade] || []);
  }, [vendor.trade]);

  const setV = (k, v) => setVendor(f => ({ ...f, [k]: v }));
  const setI = (k, v) => setInstaller(f => ({ ...f, [k]: v }));

  const canProceedStep1 = vendor.name.trim() && vendor.trade && vendor.email.trim();

  const handleFinish = async () => {
    setIsSaving(true);
    await onComplete({ vendor, requiredDocs, installer: skipInstaller ? null : installer, sendWelcome });
    setIsSaving(false);
  };

  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-primary" />
            Onboard New Vendor
          </DialogTitle>
        </DialogHeader>

        {/* Step indicator */}
        <div className="flex items-center gap-1 mb-4">
          {STEPS.map((s, idx) => {
            const Icon = s.icon;
            const done = step > s.id;
            const active = step === s.id;
            return (
              <React.Fragment key={s.id}>
                <div className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-full transition-colors ${active ? 'bg-primary text-primary-foreground' : done ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>
                  {done ? <Check className="w-3 h-3" /> : <Icon className="w-3 h-3" />}
                  <span className="hidden sm:inline">{s.label}</span>
                </div>
                {idx < STEPS.length - 1 && <div className={`flex-1 h-px ${step > s.id ? 'bg-primary/40' : 'bg-border'}`} />}
              </React.Fragment>
            );
          })}
        </div>

        {/* Step 1: Company Profile */}
        {step === 1 && (
          <div className="space-y-3">
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Company Name <span className="text-destructive">*</span></Label>
              <Input value={vendor.name} onChange={e => setV('name', e.target.value)} placeholder="e.g. ABC Plumbing Inc." />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Primary Trade <span className="text-destructive">*</span></Label>
                <Select value={vendor.trade} onValueChange={v => setV('trade', v)}>
                  <SelectTrigger><SelectValue placeholder="Select trade" /></SelectTrigger>
                  <SelectContent>{TRADES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Region</Label>
                <Input value={vendor.region} onChange={e => setV('region', e.target.value)} placeholder="e.g. Ontario" />
              </div>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Contact Person</Label>
              <Input value={vendor.contact_person} onChange={e => setV('contact_person', e.target.value)} placeholder="John Smith" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Email <span className="text-destructive">*</span></Label>
                <Input type="email" value={vendor.email} onChange={e => setV('email', e.target.value)} placeholder="info@vendor.com" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Phone</Label>
                <Input value={vendor.phone} onChange={e => setV('phone', e.target.value)} placeholder="(416) 555-0000" />
              </div>
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Address</Label>
              <Input value={vendor.address} onChange={e => setV('address', e.target.value)} placeholder="123 Main St, City, ON" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1.5 block">Notes</Label>
              <Textarea value={vendor.notes} onChange={e => setV('notes', e.target.value)} rows={2} placeholder="Any additional notes..." />
            </div>
          </div>
        )}

        {/* Step 2: Required Documents */}
        {step === 2 && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Based on <span className="font-semibold text-foreground">{vendor.trade}</span> trade, the following documents will be required. Uncheck any that don't apply.
            </p>
            <div className="space-y-2 rounded-lg border p-4 bg-muted/20">
              {(TRADE_REQUIRED_DOCS[vendor.trade] || []).map(doc => (
                <div key={doc} className="flex items-center gap-3">
                  <Checkbox
                    id={doc}
                    checked={requiredDocs.includes(doc)}
                    onCheckedChange={checked => setRequiredDocs(prev => checked ? [...prev, doc] : prev.filter(d => d !== doc))}
                  />
                  <label htmlFor={doc} className="text-sm font-medium cursor-pointer">{doc}</label>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">These will appear as pending items on the vendor's compliance checklist. You can upload actual documents later.</p>
          </div>
        )}

        {/* Step 3: Add Installer */}
        {step === 3 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">Add the primary installer for this vendor (optional).</p>
              <div className="flex items-center gap-2">
                <Checkbox id="skip" checked={skipInstaller} onCheckedChange={setSkipInstaller} />
                <label htmlFor="skip" className="text-xs text-muted-foreground cursor-pointer">Skip for now</label>
              </div>
            </div>
            {!skipInstaller && (
              <div className="space-y-3 rounded-lg border p-4">
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Installer Full Name</Label>
                  <Input value={installer.name} onChange={e => setI('name', e.target.value)} placeholder="Jane Doe" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">Trade</Label>
                    <Select value={installer.trade} onValueChange={v => setI('trade', v)}>
                      <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                      <SelectContent>{TRADES.filter(t => t !== 'Multiple').map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs text-muted-foreground mb-1.5 block">Phone</Label>
                    <Input value={installer.phone} onChange={e => setI('phone', e.target.value)} placeholder="(416) 555-0000" />
                  </div>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Email</Label>
                  <Input type="email" value={installer.email} onChange={e => setI('email', e.target.value)} placeholder="installer@vendor.com" />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 4: Welcome Email */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-4 rounded-lg border bg-muted/20">
              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5 text-primary" />
              </div>
              <div>
                <p className="text-sm font-semibold">Welcome Email to Vendor</p>
                <p className="text-xs text-muted-foreground mt-0.5">A welcome email will be sent to <span className="font-medium text-foreground">{vendor.email}</span> outlining the onboarding requirements and documents needed.</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Checkbox id="sendWelcome" checked={sendWelcome} onCheckedChange={setSendWelcome} />
              <label htmlFor="sendWelcome" className="text-sm cursor-pointer">Send welcome email to vendor</label>
            </div>
            <div className="rounded-lg border p-4 space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Summary</p>
              <p className="text-sm"><span className="text-muted-foreground">Company:</span> {vendor.name}</p>
              <p className="text-sm"><span className="text-muted-foreground">Trade:</span> {vendor.trade}</p>
              <p className="text-sm"><span className="text-muted-foreground">Contact:</span> {vendor.contact_person || '—'}</p>
              <p className="text-sm"><span className="text-muted-foreground">Email:</span> {vendor.email}</p>
              <p className="text-sm"><span className="text-muted-foreground">Required docs:</span> {requiredDocs.length > 0 ? requiredDocs.join(', ') : 'None'}</p>
              <p className="text-sm"><span className="text-muted-foreground">Installer:</span> {skipInstaller || !installer.name ? 'None yet' : installer.name}</p>
            </div>
          </div>
        )}

        {/* Navigation */}
        <div className="flex items-center justify-between pt-2 border-t">
          <Button variant="outline" onClick={step === 1 ? onClose : () => setStep(s => s - 1)} className="gap-1.5">
            {step === 1 ? 'Cancel' : <><ChevronLeft className="w-4 h-4" /> Back</>}
          </Button>
          {step < 4 ? (
            <Button onClick={() => setStep(s => s + 1)} disabled={step === 1 && !canProceedStep1} className="gap-1.5">
              Next <ChevronRight className="w-4 h-4" />
            </Button>
          ) : (
            <Button onClick={handleFinish} disabled={isSaving} className="gap-2">
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Complete Onboarding
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}