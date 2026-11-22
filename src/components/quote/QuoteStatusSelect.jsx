import React from 'react';
import { toast } from 'sonner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { SOLD_REQUIRES_IMAGE_MESSAGE } from '@/lib/attachmentUtils';

const STATUSES = ['New', 'Pending', 'Sent', 'Sold', 'Sold Paid in Full', 'Merged', 'Cancelled'];
const SOLD_STATUSES = ['Sold', 'Sold Paid in Full'];

// Contract is considered signed when both rep + customer signatures are captured, or a signed contract file is on file.
const isContractSigned = (q) =>
  !!((q.rep_signature && q.rep_signature_date && q.customer_signature && q.customer_signature_date) || q.signed_contract_url);

/**
 * Status selector for the QuoteBuilder.
 * Blocks manual selection of "Sold" / "Sold Paid in Full" until the contract is signed,
 * and blocks "Sent" while custom line items are pending approval.
 */
export default function QuoteStatusSelect({ quote, hasPendingCustomItems, onChange, readOnly, isAdmin, hasImages = true }) {
  if (readOnly) {
    return <Input value={quote.status} readOnly className="bg-muted/50" />;
  }

  const contractSigned = isContractSigned(quote);
  // Admins can override a quote into Sold even before the contract is signed.
  const soldAllowed = isAdmin || contractSigned;

  const handleSelect = (v) => {
    if (v === 'Sent' && hasPendingCustomItems) {
      toast.error('Cannot mark as Sent: custom line items are pending approval');
      return;
    }
    if (SOLD_STATUSES.includes(v) && !SOLD_STATUSES.includes(quote.status) && !hasImages) {
      toast.error(SOLD_REQUIRES_IMAGE_MESSAGE);
      return;
    }
    if (SOLD_STATUSES.includes(v) && !soldAllowed) {
      toast.error('Contract must be signed before marking as Sold');
      return;
    }
    if (SOLD_STATUSES.includes(v) && isAdmin && !contractSigned) {
      toast.success('Admin override — marking as Sold without a signed contract');
    }
    onChange(v);
  };

  return (
    <Select value={quote.status} onValueChange={handleSelect}>
      <SelectTrigger aria-label="Quote status"><SelectValue /></SelectTrigger>
      <SelectContent>
        {STATUSES.map(s => (
          <SelectItem
            key={s}
            value={s}
            disabled={(s === 'Sent' && hasPendingCustomItems) || (SOLD_STATUSES.includes(s) && !soldAllowed)}
          >
            {s}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}