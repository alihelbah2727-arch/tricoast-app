import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useKpiSoldQuotes } from '@/lib/useKpiQuotes';
import { useScopedQuoteReports } from '@/lib/useScopedQuoteReports';
import CommissionsPanel from '@/components/reporting/CommissionsPanel';

// Commissions Payable inside the Finance Hub — the same panel Reporting uses,
// opened on the payable detail view so consultant payouts are worked in place.
export default function CommissionsPayableTab() {
  const { soldQuotes } = useKpiSoldQuotes();
  const reports = useScopedQuoteReports(soldQuotes.map(q => q.id), soldQuotes.length > 0);
  const reportMap = useMemo(() => {
    const map = {};
    reports.forEach(r => { if (r.quote_id) map[r.quote_id] = r; });
    return map;
  }, [reports]);

  const { data: deductions = [] } = useQuery({
    queryKey: ['commissionDeductions'],
    queryFn: () => base44.entities.CommissionDeduction.list('-deduction_date', 1000),
    staleTime: 120000,
  });

  return (
    <CommissionsPanel
      soldQuotes={soldQuotes}
      reportMap={reportMap}
      deductions={deductions}
      initialView="detail"
    />
  );
}