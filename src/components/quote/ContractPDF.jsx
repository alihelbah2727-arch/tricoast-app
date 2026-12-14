import React from 'react';
import { Button } from '@/components/ui/button';
import { FileText } from 'lucide-react';
import { buildContractHtmlForQuote } from '@/lib/buildContractHtmlForQuote';

// `children` (new UI) replaces the button's own text and icon, so a menu can word it its own way.
export default function ContractPDF({ quote, services, materials, sourceQuotes = [], onPreview, children, className = 'gap-2' }) {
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
    <Button variant="outline" onClick={handleClick} className={className}>
      {children || <><FileText className="w-4 h-4" /> Contract PDF</>}
    </Button>
  );
}