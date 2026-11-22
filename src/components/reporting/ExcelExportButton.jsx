import React from 'react';
import { Button } from '@/components/ui/button';
import { Download } from 'lucide-react';

export default function ExcelExportButton({ onClick, label = 'Export Excel', count, className = '', size = 'sm', variant = 'outline' }) {
  return (
    <Button variant={variant} size={size} onClick={onClick} className={`gap-1.5 ${className}`} title="Download as Excel (.xlsx)">
      <Download className="w-3.5 h-3.5" />
      {label}{count != null ? ` (${count})` : ''}
    </Button>
  );
}