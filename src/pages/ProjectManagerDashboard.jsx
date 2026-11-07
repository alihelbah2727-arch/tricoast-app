import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Loader2, BookOpen } from 'lucide-react';
import PMBriefing from '@/components/dashboard/PMBriefing';
import PMTreeHub from '@/components/pm/tree/PMTreeHub';
import PMHubHeader from '@/components/pm/tree/PMHubHeader';
import PMHubManual from '@/components/pm/tree/PMHubManual';
import AfsAlertPanel from '@/components/notifications/AfsAlertPanel';
import { computeP1VerifiedMap } from '@/lib/p1Verified';
import { isAfsQuote } from '@/lib/jobAfsRollup';

export default function ProjectManagerDashboard() {
  const [manualOpen, setManualOpen] = useState(false);
  const { data: quotes = [], isLoading: quotesLoading } = useQuery({
    queryKey: ['pm-dashboard-quotes'],
    queryFn: () =>
      base44.entities.Quote.filter(
        { status: { $in: ['Sold', 'Sold Paid in Full', 'Merged', 'Cancelled'] } },
        '-updated_date',
        2000
      ),
    staleTime: 120000,
  });

  const { data: quoteReports = [], isLoading: reportsLoading } = useQuery({
    queryKey: ['pm-dashboard-reports'],
    queryFn: () => base44.entities.QuoteReport.list(null, 3000),
    staleTime: 120000,
  });

  const { data: materialLineItems = [], isLoading: materialsLoading } = useQuery({
    queryKey: ['pm-dashboard-materials'],
    queryFn: () => base44.entities.MaterialLineItem.list(null, 2000),
    staleTime: 120000,
  });

  const { data: roughMaterialLists = [], isLoading: roughListsLoading } = useQuery({
    queryKey: ['pm-dashboard-rough-lists'],
    queryFn: () => base44.entities.RoughMaterialList.list(null, 3000),
    staleTime: 120000,
  });

  const loading = quotesLoading || reportsLoading || materialsLoading || roughListsLoading;

  // Only P1-verified jobs are surfaced in the Project Manager Dashboard.
  const p1Quotes = useMemo(
    () => {
      const map = computeP1VerifiedMap(quotes, quoteReports);
      return quotes.filter(q => map[q.id] === true);
    },
    [quotes, quoteReports]
  );

  return (
    <div className="space-y-6">
      <PMHubHeader
        jobCount={p1Quotes.filter(q => !isAfsQuote(q)).length}
        actions={
          <button
            onClick={() => setManualOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border border-border bg-card text-muted-foreground hover:border-teal-400 hover:text-foreground transition-colors"
            title="What does everything on this hub mean?"
          >
            <BookOpen className="w-4 h-4" /> Hub Manual
          </button>
        }
      />
      <PMHubManual open={manualOpen} onOpenChange={setManualOpen} />

      <AfsAlertPanel />

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="space-y-6">
          <PMBriefing
            quotes={p1Quotes}
            quoteReports={quoteReports}
            materialLineItems={materialLineItems}
            roughMaterialLists={roughMaterialLists}
          />
          <PMTreeHub
            quotes={p1Quotes}
            quoteReports={quoteReports}
            materialLineItems={materialLineItems}
            roughMaterialLists={roughMaterialLists}
          />
        </div>
      )}
    </div>
  );
}