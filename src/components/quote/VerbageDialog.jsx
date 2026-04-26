import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

const GENERIC_VERBIAGE = {
  quote: `Dear {customer_name},

Thank you again for taking the time to meet with me regarding your renovation project.

Attached is your detailed quote for review. It outlines the scope of work, estimated materials, timelines, and total project cost.

Please take your time reviewing everything and let me know if you have any questions. I'd be happy to schedule a quick call to walk through the proposal, discuss options, or adjust the scope if needed.

About the Quote

Where noted, I have included allowances for finishing materials. These are budget estimates built into the project total:

• If your final selections exceed the allowance, you simply pay the difference.
• If selections come in under allowance, you receive a credit.
• Materials can be sourced through Home Depot or other suppliers depending on your preferences and project requirements.

Why Work With Us?

• Renovations backed by Home Depot's warranty program
• Work completed by licensed and experienced trades
• Insurance and covered by WCB

If helpful, I'd also be glad to assist with material selection and showroom visits to help finalize the design details.

Financing Options Available Through Home Depot

Credit Card – No interest if paid in full within 12 months (Home Depot Credit Services)

Project Loan – 0% interest for 3 months, up to $50,000 on approved credit (Home Depot Project Loan)

Once you're ready to move forward, I'll guide you through the next steps to get your project scheduled.

I look forward to hearing your feedback on the proposal.

Best regards,
{sales_rep_name}
TRICOAST RENOVATIONS
{sales_rep_email}`,
  contract: `Dear {customer_name},

Great speaking with you about your renovation project.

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

Best regards,
{sales_rep_name}
TRICOAST RENOVATIONS
{sales_rep_email}`
};

export default function VerbageDialog({ open, onClose, onProceed, type, loading }) {
  const [useGeneric, setUseGeneric] = useState(true);
  const [customText, setCustomText] = useState('');

  const handleProceed = () => {
    const verbiage = useGeneric ? GENERIC_VERBIAGE[type] : customText;
    onProceed(verbiage);
    setCustomText('');
    setUseGeneric(true);
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Choose {type === 'quote' ? 'Quote' : 'Contract'} Verbiage</DialogTitle>
        </DialogHeader>
        
        <div className="space-y-4">
          <RadioGroup value={useGeneric ? 'generic' : 'custom'} onValueChange={(val) => setUseGeneric(val === 'generic')}>
            <div className="flex items-center space-x-2 p-3 border rounded-lg cursor-pointer hover:bg-muted/50">
              <RadioGroupItem value="generic" id="generic" />
              <Label htmlFor="generic" className="cursor-pointer flex-1">
                <span className="font-semibold">Use Generic Template</span>
                <p className="text-xs text-muted-foreground mt-1">Standard professional verbiage</p>
              </Label>
            </div>
            <div className="flex items-start space-x-2 p-3 border rounded-lg cursor-pointer hover:bg-muted/50">
              <RadioGroupItem value="custom" id="custom" className="mt-1" />
              <Label htmlFor="custom" className="cursor-pointer flex-1">
                <span className="font-semibold">Use Custom Verbiage</span>
                <p className="text-xs text-muted-foreground mt-1">Enter your own message</p>
              </Label>
            </div>
          </RadioGroup>

          {!useGeneric && (
            <Textarea
              placeholder="Enter your custom message..."
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
              rows={5}
              className="text-sm"
            />
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleProceed} disabled={loading || (!useGeneric && !customText.trim())}>
            {loading ? 'Sending...' : 'Send'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}