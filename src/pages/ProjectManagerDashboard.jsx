import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Loader2, BookOpen } from 'lucide-react';
import PMBriefing from '@/components/dashboard/PMBriefing';
import PMTreeHub from '@/components/pm/tree/PMTreeHub';
import PMHubHeader from '@/components/pm/tree/PMHubHeader';
import PMHubManual from '@/components/pm/tree/PMHubManual';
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

  // AFS change orders belong to their sold job whatever their own status is — a
  // change order still pending approval is part of the job — so they are loaded
  // separately (the main query only returns sold / merged / cancelled quotes).
  const { data: afsQuotes = [], isLoading: afsLoading } = useQuery({
    queryKey: ['pm-dashboard-afs-quotes'],
    queryFn: async () => {
      const rows = await base44.entities.Quote.filter({ parent_quote_id: { $exists: true } }, '-updated_date', 2000);
      return (rows || []).filter(isAfsQuote);
    },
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

  const loading = quotesLoading || reportsLoading || materialsLoading || roughListsLoading || afsLoading;

  // Sold quotes plus every AFS change order raised on them, in any status.
  const allQuotes = useMemo(() => {
    const byId = new Map();
    quotes.forEach(q => byId.set(q.id, q));
    afsQuotes.forEach(q => { if (!byId.has(q.id)) byId.set(q.id, q); });
    return [...byId.values()];
  }, [quotes, afsQuotes]);

  // Only P1-verified jobs are surfaced in the Project Manager Dashboard.
  const p1Quotes = useMemo(
    () => {
      const map = computeP1VerifiedMap(allQuotes, quoteReports);
      const verifiedIds = new Set(allQuotes.filter(q => map[q.id] === true).map(q => q.id));
      // An AFS change order is part of its parent job, so it shows whenever that
      // job does — a pending change order has no P1 verification of its own.
      return allQuotes.filter(q => map[q.id] === true || (isAfsQuote(q) && verifiedIds.has(q.parent_quote_id)));
    },
    [allQuotes, quoteReports]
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