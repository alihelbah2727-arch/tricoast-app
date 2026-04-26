import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

const GENERIC_VERBIAGE = {
  quote: `Dear {customer_name},

Thank you for considering Tri Coast Renovations. Please find your quote details below.

Quote Number: {quote_number}
Renovation Type: {renovation_type}
Total: {total}

Please reach out to your consultant {sales_rep_name} ({sales_rep_email}) if you have any questions.

Best regards,
Tri Coast Renovations`,
  contract: `Dear {customer_name},

Please review and sign your renovation contract below. To sign, reply to this email with "I agree to the terms and conditions of Quote {quote_number}" along with your full name and date, or contact your consultant to arrange an in-person signature.

Best regards,
{sales_rep_name}
Tri Coast Renovations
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