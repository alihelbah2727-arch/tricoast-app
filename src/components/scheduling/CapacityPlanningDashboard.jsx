import React, { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { addWeeks, startOfWeek, format, isWithinInterval, endOfWeek, addDays, parseISO } from 'date-fns';
import { Droplets, Zap, Wind, Wrench, ChevronLeft, ChevronRight, AlertTriangle, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

const TRADE_CONFIG = {
  Labour:     { icon: Wrench,   color: 'bg-slate-100 text-slate-700',   bar: 'bg-slate-400',   dot: 'bg-slate-500' },
  Plumbing:   { icon: Droplets, color: 'bg-blue-50 text-blue-700',      bar: 'bg-blue-400',    dot: 'bg-blue-500' },
  Electrical: { icon: Zap,      color: 'bg-amber-50 text-amber-700',    bar: 'bg-amber-400',   dot: 'bg-amber-500' },
  HVAC:       { icon: Wind,     color: 'bg-emerald-50 text-emerald-700', bar: 'bg-emerald-400', dot: 'bg-emerald-500' },
};

// High-load threshold (jobs per contractor per week)
const BUSY_THRESHOLD = 3;
const MAX_DISPLAY = 6; // weeks to show

function parseEntry(entry) {
  if (!entry) return null;
  if (typeof entry === 'object' && entry.date) return entry;
  return { date: entry, type: 'tentative' };
}

export default function CapacityPlanningDashboard({ quotes }) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedCell, setSelectedCell] = useState(null); // { weekIdx, contractorId }
  const [selectedTrade, setSelectedTrade] = useState(null); // for filtering
  const [selectedDistrict, setSelectedDistrict] = useState(null); // for filtering by district

  // Extract unique districts from quotes
  const districts = useMemo(() => {
    const districtSet = new Set();
    quotes.forEach(q => {
      if (q.district) districtSet.add(q.district);
    });
    return [...districtSet].sort();
  }, [quotes]);

  const soldQuotes = useMemo(() =>
    quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full'),
    [quotes]
  );

  // Filter sold quotes by selected district
  const filteredSoldQuotes = useMemo(() => {
    return soldQuotes.filter(q => {
      if (!selectedDistrict) return true;
      return q.district === selectedDistrict;
    });
  }, [soldQuotes, selectedDistrict]);

  // Fetch installers for each trade
  const { data: installers } = useQuery({
    queryKey: ['installers-for-capacity'],
    queryFn: async () => {
      const allInstallers = await base44.entities.Installer.list();
      return allInstallers.filter(i => i.is_active !== false);
    },
  });

  // Build week buckets starting from current week + offset
  const weeks = useMemo(() => {
    const base = startOfWeek(addWeeks(new Date(), weekOffset), { weekStartsOn: 1 });
    return Array.from({ length: MAX_DISPLAY }, (_, i) => {
      const start = addWeeks(base, i);
      const end   = endOfWeek(start, { weekStartsOn: 1 });
      return { start, end, label: format(start, 'MMM d') };
    });
  }, [weekOffset]);

  // Get contractors for a specific trade
  const getContractorsForTrade = (trade) => {
    if (!installers) return [];
    return installers.filter(i => i.trade === trade);
  };

  // For each week × contractor, collect matching quotes
  const grid = useMemo(() => {
    return weeks.map(week => {
      const byContractor = {};
      TRADES.forEach(trade => {
        const contractors = getContractorsForTrade(trade);
        contractors.forEach(contractor => {
          byContractor[contractor.id] = {
            contractor,
            jobs: filteredSoldQuotes.filter(q => {
              const entry = parseEntry(q.trade_start_dates?.[trade]);
              if (!entry?.date) return false;
              const d = parseISO(entry.date);
              return isWithinInterval(d, { start: week.start, end: week.end });
            }),
          };
        });
      });
      return byContractor;
    });
  }, [weeks, filteredSoldQuotes, installers]);

  // Summary stats per contractor across all shown weeks
  const contractorTotals = useMemo(() => {
    if (!installers) return [];
    return installers
      .filter(i => TRADES.includes(i.trade))
      .map(contractor => ({
        contractor,
        total: grid.reduce((sum, w) => sum + (w[contractor.id]?.jobs.length || 0), 0),
        peakWeek: Math.max(...grid.map(w => w[contractor.id]?.jobs.length || 0)),
      }))
      .filter(c => c.total > 0);
  }, [grid, installers]);

  const maxJobs = useMemo(() =>
    Math.max(1, ...grid.flatMap(w => Object.values(w).map(c => c.jobs.length))),
    [grid]
  );

  const selectedJobs = selectedCell
    ? grid[selectedCell.weekIdx]?.[selectedCell.contractorId]?.jobs || []
    : [];

  if (!installers) {
    return (
      <Card className="p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-6 bg-muted rounded w-1/3" />
          <div className="h-20 bg-muted rounded" />
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filters: Trade and District */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex gap-2 overflow-x-auto pb-2 flex-1">
          <Button
            variant={selectedTrade === null ? 'default' : 'outline'}
            size="sm"
            onClick={() => setSelectedTrade(null)}
          >
            All Trades
          </Button>
          {TRADES.map(trade => (
            <Button
              key={trade}
              variant={selectedTrade === trade ? 'default' : 'outline'}
              size="sm"
              onClick={() => setSelectedTrade(selectedTrade === trade ? null : trade)}
            >
              {trade}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground whitespace-nowrap">District:</span>
          <select
            value={selectedDistrict || ''}
            onChange={(e) => setSelectedDistrict(e.target.value || null)}
            className="border rounded-md px-3 py-1.5 text-sm bg-background min-w-[180px]"
          >
            <option value="">All Districts</option>
            {districts.map(d => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Contractor summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {contractorTotals.map(({ contractor, total, peakWeek }) => {
          const cfg = TRADE_CONFIG[contractor.trade];
          const Icon = cfg.icon;
          return (
            <Card key={contractor.id} className={`p-4 flex items-center gap-3 ${cfg.color} border-0`}>
              <User className="w-5 h-5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium opacity-70 truncate">{contractor.name}</p>
                <p className="text-xs opacity-60">{contractor.trade}</p>
                <p className="text-lg font-bold leading-none">{total}</p>
                <p className="text-[10px] opacity-60 mt-0.5">peak {peakWeek}/wk</p>
              </div>
              {peakWeek >= BUSY_THRESHOLD && (
                <AlertTriangle className="w-4 h-4 ml-auto opacity-60 text-amber-600 shrink-0" title="High load week" />
              )}
            </Card>
          );
        })}
      </div>

      {/* Heat-map grid */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b bg-muted/20">
          <h3 className="text-sm font-semibold">Contractor Capacity by Week</h3>
          <div className="flex items-center gap-1">
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setWeekOffset(o => o - 1)}>
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Button size="sm" variant="ghost" className="h-7 text-xs px-2" onClick={() => setWeekOffset(0)}>
              This Week
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setWeekOffset(o => o + 1)}>
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b">
                <th className="text-left px-4 py-2 text-muted-foreground font-medium w-40">Contractor</th>
                {weeks.map((w, i) => (
                  <th key={i} className="text-center px-2 py-2 text-muted-foreground font-medium min-w-[90px]">
                    <div>{w.label}</div>
                    <div className="text-[10px] font-normal opacity-60">{format(w.end, 'MMM d')}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {installers
                ?.filter(i => TRADES.includes(i.trade))
                .filter(i => selectedTrade ? i.trade === selectedTrade : true)
                .map(contractor => {
                  const cfg = TRADE_CONFIG[contractor.trade];
                  return (
                    <tr key={contractor.id} className="border-b last:border-0 hover:bg-muted/10">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full ${cfg.dot}`} />
                          <div className="min-w-0">
                            <p className="font-medium truncate">{contractor.name}</p>
                            <p className="text-[10px] text-muted-foreground">{contractor.trade}</p>
                          </div>
                        </div>
                      </td>
                      {weeks.map((_, wIdx) => {
                        const contractorData = grid[wIdx]?.[contractor.id];
                        const jobs = contractorData?.jobs || [];
                        const count = jobs.length;
                        const isHigh = count >= BUSY_THRESHOLD;
                        const isSel = selectedCell?.weekIdx === wIdx && selectedCell?.contractorId === contractor.id;
                        const pct = Math.round((count / maxJobs) * 100);

                        return (
                          <td
                            key={wIdx}
                            className={`px-2 py-2 text-center cursor-pointer transition-colors ${isSel ? 'bg-primary/10' : 'hover:bg-muted/30'}`}
                            onClick={() => setSelectedCell(isSel ? null : { weekIdx: wIdx, contractorId: contractor.id })}
                          >
                            {count === 0 ? (
                              <span className="text-muted-foreground/30">—</span>
                            ) : (
                              <div className="flex flex-col items-center gap-1">
                                <span className={`font-bold text-sm ${isHigh ? 'text-amber-600' : 'text-foreground'}`}>
                                  {count}
                                </span>
                                <div className="w-full bg-muted rounded-full h-1.5">
                                  <div
                                    className={`h-1.5 rounded-full transition-all ${isHigh ? 'bg-amber-400' : cfg.bar}`}
                                    style={{ width: `${Math.max(pct, 15)}%` }}
                                  />
                                </div>
                                {isHigh && <AlertTriangle className="w-3 h-3 text-amber-500" />}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>

        {/* Legend */}
        <div className="px-4 py-2 border-t bg-muted/10 flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-400" /> High load (≥{BUSY_THRESHOLD} jobs)</span>
          <span>Click a cell to see jobs</span>
        </div>
      </Card>

      {/* Selected cell drill-down */}
      {selectedCell && selectedJobs.length > 0 && (
        <Card className="p-4">
          <p className="text-xs font-semibold text-foreground mb-3">
            {selectedJobs[0]?.customer_name && grid[selectedCell.weekIdx]?.[selectedCell.contractorId]?.contractor.name} · Week of {weeks[selectedCell.weekIdx]?.label} — {selectedJobs.length} job{selectedJobs.length !== 1 ? 's' : ''}
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {selectedJobs.map(q => {
              const contractor = grid[selectedCell.weekIdx]?.[selectedCell.contractorId]?.contractor;
              const entry = parseEntry(q.trade_start_dates?.[contractor?.trade]);
              const isTentative = entry?.type === 'tentative';
              return (
                <div key={q.id} className="flex items-start gap-2.5 p-3 rounded-lg border bg-muted/20">
                  <span className={`mt-1 w-2 h-2 rounded-full shrink-0 ${TRADE_CONFIG[contractor.trade].dot}`} />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{q.customer_name}</p>
                    <p className="text-[10px] text-muted-foreground">{q.quote_number} · {q.renovation_type}</p>
                    <p className="text-[10px] text-muted-foreground">{q.region}{q.district ? ` · ${q.district}` : ''}</p>
                    {entry?.date && (
                      <p className={`text-[10px] mt-0.5 font-medium ${isTentative ? 'text-amber-600 italic' : 'text-emerald-700'}`}>
                        {isTentative ? '~' : ''}{entry.date}
                        {isTentative ? ' (tentative)' : ' (confirmed)'}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}