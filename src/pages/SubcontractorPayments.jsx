import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { HardHat, ArrowLeft } from 'lucide-react';
import SubcontractorPaymentsView from '@/components/finance/SubcontractorPaymentsView';

// Full page view of the same subcontractor payments surface shown in the
// Finance Hub Subcontractors tab — one implementation, one set of numbers.
export default function SubcontractorPayments() {
  const navigate = useNavigate();

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate('/finance')}>
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div className="p-2 rounded-lg bg-secondary/10">
          <HardHat className="w-5 h-5 text-secondary" />
        </div>
        <div>
          <h1 className="text-xl font-bold">Subcontractor Payments</h1>
          <p className="text-sm text-muted-foreground">Manage and track payments to subcontractors</p>
        </div>
      </div>

      <SubcontractorPaymentsView />
    </div>
  );
}