import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Download, Loader2 } from 'lucide-react';
import { toast } from '@/components/ui/use-toast';

/**
 * Downloads the branded Tri Coast OS Escalation Summary Report as a PDF.
 * The document is rendered server-side (same report the weekly email sends).
 */
export default function EscalationReportButton() {
  const [busy, setBusy] = useState(false);

  const downloadPdf = async () => {
    setBusy(true);
    try {
      const res = await base44.functions.invoke('generateEscalationReport', { period_days: 30 });
      const url = res.data?.file_url;
      if (!url) throw new Error(res.data?.error || 'The report could not be generated.');
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      toast({
        title: 'Report not generated',
        description: error?.response?.data?.error || error.message || 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button variant="outline" onClick={downloadPdf} disabled={busy} className="gap-2">
      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
      {busy ? 'Building report…' : 'Report PDF'}
    </Button>
  );
}