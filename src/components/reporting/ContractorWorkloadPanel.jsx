import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { formatCurrency } from '@/lib/quoteUtils';
import { HardHat, Briefcase, MapPin, User, ChevronDown, ChevronRight } from 'lucide-react';

const TRADE_COLORS = {
  Plumbing: 'bg-blue-50 text-blue-700 border-blue-200',
  Electrical: 'bg-yellow-50 text-yellow-700 border-yellow-200',
  HVAC: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  General: 'bg-purple-50 text-purple-700 border-purple-200',
};

export default function ContractorWorkloadPanel({ soldQuotes }) {
  const [expanded, setExpanded] = useState({});

  const { data: contractors = [], isLoading } = useQuery({
    queryKey: ['contractors-workload'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getSharePointContractors', {});
      return res.data.contractors || [];
    },
  });

  // Map contractors to their active projects based on region matching
  const contractorWorkload = useMemo(() => {
    return contractors
      .filter(c => c.active !== false)
      .map(c => {
        const activeProjects = soldQuotes.filter(q =>
          q.region && c.region &&
          q.region.toLowerCase().includes(c.region.toLowerCase())
        );
        return { ...c, activeProjects };
      })
      .sort((a, b) => b.activeProjects.length - a.activeProjects.length);
  }, [contractors, soldQuotes]);

  const toggleExpand = (name) => setExpanded(prev => ({ ...prev, [name]: !prev[name] }));

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  const totalActive = contractorWorkload.reduce((s, c) => s + c.activeProjects.length, 0);

  return (
    <div className="space-y-4">
      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Total Contractors</p>
          <p className="text-2xl font-bold">{contractorWorkload.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Active Projects</p>
          <p className="text-2xl font-bold text-primary">{totalActive}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Avg Projects / Contractor</p>
          <p className="text-2xl font-bold">
            {contractorWorkload.length > 0 ? (totalActive / contractorWorkload.length).toFixed(1) : '0'}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Contractors with Work</p>
          <p className="text-2xl font-bold text-emerald-600">
            {contractorWorkload.filter(c => c.activeProjects.length > 0).length}
          </p>
        </Card>
      </div>

      {/* Contractor List */}
      <Card className="p-6">
        <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
          <HardHat className="w-4 h-4" /> Contractor Workload — Active Projects
        </h3>
        {contractorWorkload.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">No contractors found.</p>
        ) : (
          <div className="space-y-2">
            {contractorWorkload.map(c => (
              <div key={c.name} className="border rounded-lg overflow-hidden">
                {/* Contractor Header Row */}
                <button
                  className="w-full flex items-center gap-3 p-3 hover:bg-muted/30 transition-colors text-left"
                  onClick={() => toggleExpand(c.name)}
                >
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border shrink-0 ${TRADE_COLORS[c.trade] || 'bg-muted text-muted-foreground border-border'}`}>
                    {c.trade}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{c.name}</p>
                    <div className="flex items-center gap-3 mt-0.5">
                      {c.region && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <MapPin className="w-3 h-3" />{c.region}
                        </span>
                      )}
                      {c.email && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground hidden sm:flex">
                          <User className="w-3 h-3" />{c.email}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-full ${
                      c.activeProjects.length > 0
                        ? 'bg-primary/10 text-primary'
                        : 'bg-muted text-muted-foreground'
                    }`}>
                      <Briefcase className="w-3 h-3" />
                      {c.activeProjects.length} active
                    </span>
                    {c.activeProjects.length > 0 && (
                      expanded[c.name]
                        ? <ChevronDown className="w-4 h-4 text-muted-foreground" />
                        : <ChevronRight className="w-4 h-4 text-muted-foreground" />
                    )}
                  </div>
                </button>

                {/* Expanded Projects List */}
                {expanded[c.name] && c.activeProjects.length > 0 && (
                  <div className="border-t bg-muted/20">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b bg-muted/40">
                          <th className="text-left py-2 px-4 font-medium text-muted-foreground">Quote #</th>
                          <th className="text-left py-2 px-4 font-medium text-muted-foreground">Customer</th>
                          <th className="text-left py-2 px-4 font-medium text-muted-foreground">Renovation Type</th>
                          <th className="text-left py-2 px-4 font-medium text-muted-foreground">Region</th>
                          <th className="text-right py-2 px-4 font-medium text-muted-foreground">Total</th>
                          <th className="text-left py-2 px-4 font-medium text-muted-foreground">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {c.activeProjects.map(q => (
                          <tr key={q.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                            <td className="py-2 px-4 font-mono">{q.quote_number}</td>
                            <td className="py-2 px-4 font-medium">{q.customer_name}</td>
                            <td className="py-2 px-4 text-muted-foreground">{q.renovation_type || '—'}</td>
                            <td className="py-2 px-4 text-muted-foreground">{q.region || '—'}</td>
                            <td className="py-2 px-4 text-right font-semibold">{formatCurrency(q.total)}</td>
                            <td className="py-2 px-4">
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-xs font-medium">
                                {q.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}