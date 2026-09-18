import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Loader2 } from 'lucide-react';
import ProjectManagerView from '@/components/scheduling/ProjectManagerView';
import MaterialRequestsPanel from '@/components/scheduling/MaterialRequestsPanel';
import PMBriefing from '@/components/dashboard/PMBriefing';

export default function ProjectManagerDashboard() {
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Project Manager Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Your assigned sold jobs, outstanding actions, and project progress at a glance.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="space-y-6">
          <PMBriefing
            quotes={quotes}
            quoteReports={quoteReports}
            materialLineItems={materialLineItems}
            roughMaterialLists={roughMaterialLists}
          />
          <MaterialRequestsPanel quotes={quotes} />
          <ProjectManagerView
            quotes={quotes}
            quoteReports={quoteReports}
            materialLineItems={materialLineItems}
            roughMaterialLists={roughMaterialLists}
          />
        </div>
      )}
    </div>
  );
}