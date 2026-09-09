import React from 'react';
import { Button } from '@/components/ui/button';
import { FileText } from 'lucide-react';
import { buildContractHTML, buildAddOnContractHTML, buildPrivateContractHTML, buildAlbertaContractHTML, buildBCContractHTML, isBC } from '@/lib/contractUtils';

const isAlbertaRegion = (region) => region === 'Calgary' || region === 'Edmonton';

export default function ContractPDF({ quote, services, materials, sourceQuotes = [], onPreview }) {
  const isAddOn = !!quote.parent_quote_id;

  const handleClick = () => {
    const htmlContent = quote.is_private
      ? buildPrivateContractHTML(quote, services, materials, null, sourceQuotes)
      : isAddOn
        ? buildAddOnContractHTML(quote, services, materials, null)
        : isBC(quote.region)
          ? buildBCContractHTML(quote, services, materials, null, sourceQuotes)
          : isAlbertaRegion(quote.region)
            ? buildAlbertaContractHTML(quote, services, materials, null, sourceQuotes)
            : buildContractHTML(quote, services, materials, null, sourceQuotes);
    const label = isAddOn ? `Change Order – ${quote.quote_number}` : `Contract – ${quote.quote_number}`;
    if (onPreview) {
      onPreview(htmlContent, label);
    } else {
      const printWindow = window.open('', '_blank');
      printWindow.document.write(htmlContent);
      printWindow.document.close();
      setTimeout(() => printWindow.print(), 300);
    }
  };

  return (
    <Button variant="outline" onClick={handleClick} className="gap-2">
      <FileText className="w-4 h-4" /> Contract PDF
    </Button>
  );
}