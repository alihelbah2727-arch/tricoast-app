import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import GapAnalysisSummary from '@/components/customer/GapAnalysisSummary';

export default function GapAnalysisReport() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { result, ourQuote, renovationType } = state || {};

  if (!result) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4">
        <p className="text-muted-foreground text-sm">No analysis data found. Please run a comparison first.</p>
        <Button variant="outline" onClick={() => navigate(-1)} className="gap-2">
          <ArrowLeft className="w-4 h-4" /> Go Back
        </Button>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => navigate(-1)} className="gap-2">
            <ArrowLeft className="w-4 h-4" /> Back
          </Button>
          <div>
            <h1 className="text-xl font-bold text-foreground">Gap Analysis Report</h1>
            {renovationType && <p className="text-sm text-muted-foreground">{renovationType}</p>}
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => window.print()} className="gap-2">
          <Printer className="w-4 h-4" /> Print
        </Button>
      </div>
      <GapAnalysisSummary result={result} ourQuote={ourQuote} renovationType={renovationType} />
    </div>
  );
}