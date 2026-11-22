import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { HardHat, ExternalLink, CheckCircle2, XCircle, Briefcase } from 'lucide-react';

const SCOPE_COLORS = {
  Plumbing: 'text-blue-700 bg-blue-50',
  Electrical: 'text-yellow-700 bg-yellow-50',
  HVAC: 'text-emerald-700 bg-emerald-50',
  General: 'text-purple-700 bg-purple-50',
  All: 'text-slate-700 bg-slate-100',
};

export default function ContractorsSettings() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['contractors'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getSharePointContractors', {});
      return res.data.contractors || [];
    },
  });

  const contractors = data || [];

  const { data: activeQuotes = [] } = useQuery({
    queryKey: ['activeQuotesForContractors'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Sold' }),
  });

  // Count active (Sold) quotes per contractor based on region match
  const activeCountByName = useMemo(() => {
    const map = {};
    contractors.forEach(c => {
      if (!c.region) { map[c.name] = 0; return; }
      map[c.name] = activeQuotes.filter(q =>
        q.region && q.region.toLowerCase().includes(c.region.toLowerCase())
      ).length;
    });
    return map;
  }, [contractors, activeQuotes]);

  return (
    <Card className="p-6 mt-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Contractors</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Pulled from SharePoint — Contractor Scopes list.{' '}
            <a
              href="https://tricoastreno.sharepoint.com/sites/QuotationsManagement/Lists/Contractor%20Scopes/AllItems.aspx"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 text-primary hover:underline"
            >
              Manage in SharePoint <ExternalLink className="w-3 h-3" />
            </a>
          </p>
        </div>
        <span className="text-xs text-muted-foreground">{contractors.length} contractors</span>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-6">
          <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : error ? (
        <div className="text-center py-8 text-destructive text-sm">
          Failed to load contractors from SharePoint.
        </div>
      ) : contractors.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground text-sm">
          <HardHat className="w-8 h-8 mx-auto mb-2 opacity-30" />
          No contractors found
        </div>
      ) : (
        <div className="space-y-2">
          {contractors.map(c => (
            <div key={c.id} className="flex items-center gap-3 p-3 bg-muted/40 rounded-lg">
              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full shrink-0 ${SCOPE_COLORS[c.trade] || 'bg-muted text-muted-foreground'}`}>
                {c.trade}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{c.name}</p>
                {c.email && <p className="text-xs text-muted-foreground truncate">{c.email}</p>}
              </div>
              {c.phone && <p className="text-xs text-muted-foreground hidden sm:block">{c.phone}</p>}
              <div className="flex items-center gap-3 shrink-0">
                <span className="flex items-center gap-1 text-xs text-primary font-medium">
                  <Briefcase className="w-3.5 h-3.5" />
                  {activeCountByName[c.name] ?? 0} active
                </span>
                {c.active ? (
                  <span className="flex items-center gap-1 text-xs text-emerald-600">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Active
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <XCircle className="w-3.5 h-3.5" /> Inactive
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}