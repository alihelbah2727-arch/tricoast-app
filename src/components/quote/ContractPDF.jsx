import React from 'react';
import { Button } from '@/components/ui/button';
import { FileText } from 'lucide-react';
import { buildContractHtmlForQuote } from '@/lib/buildContractHtmlForQuote';

export default function ContractPDF({ quote, services, materials, sourceQuotes = [], onPreview }) {
  const handleClick = () => {
    const { html: htmlContent, label } = buildContractHtmlForQuote(quote, services, materials, sourceQuotes);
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