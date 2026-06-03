import React from 'react';
import { Button } from '@/components/ui/button';
import { FileText } from 'lucide-react';
import { buildContractHTML } from '@/lib/contractUtils';

export default function ContractPDF({ quote, services, materials, sourceQuotes = [], onPreview }) {
  const handleClick = () => {
    const htmlContent = buildContractHTML(quote, services, materials, null, sourceQuotes);
    if (onPreview) {
      onPreview(htmlContent, `Contract – ${quote.quote_number}`);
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