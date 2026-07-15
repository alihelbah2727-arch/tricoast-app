import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar, Users, CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import { format, addWeeks, startOfWeek, endOfWeek, isWithinInterval, parseISO } from 'date-fns';

const TRADE_COLORS = {
  Labour: 'bg-slate-100 text-slate-700 border-slate-200',
  Plumbing: 'bg-blue-50 text-blue-700 border-blue-200',
  Electrical: 'bg-amber-50 text-amber-700 border-amber-200',
  HVAC: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const AVAILABILITY_CONFIG = {
  available: { icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50', label: 'Available' },
  limited: { icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50', label: 'Limited' },
  full: { icon: AlertCircle, color: 'text-red-600', bg: 'bg-red-50', label: 'Fully Booked' },
};

export default function ContractorAvailability({ subcontractor }) {
  const { data: installers } = useQuery({
    queryKey: ['installers-availability', subcontractor?.id],
    queryFn: async () => {
      const all = await base44.entities.Installer.list();
      const active = all.filter(i => i.is_active !== false);
      // If a subcontractor is provided, filter to only their installers
      if (subcontractor) {
        const subNames = new Set([
          subcontractor.installer_name,
          ...(subcontractor.installers || []).map(i => i.name),
        ].filter(Boolean));
        return active.filter(i => i.vendor_id === subcontractor.id || subNames.has(i.name));
      }
      return active;
    },
  });

  const { data: quotes } = useQuery({
    queryKey: ['all-sold-quotes'],
    queryFn: () => base44.entities.Quote.list(),
  });

  const weeks = useMemo(() => {
    const base = startOfWeek(new Date(), { weekStartsOn: 1 });
    return Array.from({ length: 4 }, (_, i) => {
      const start = addWeeks(base, i);
      const end = endOfWeek(start, { weekStartsOn: 1 });
      return { start, end, label: format(start, 'MMM d') };
    });
  }, []);

  const contractorAvailability = useMemo(() => {
    if (!installers || !quotes) return [];

    const soldQuotes = quotes.filter(q => 
      ['Sold', 'Sold Paid in Full'].includes(q.status) && q.is_active !== false
    );

    return installers.map(contractor => {
      const trade = contractor.trade;
      const weeklyJobs = weeks.map(week => {
        const jobsInWeek = soldQuotes.filter(q => {
          const entry = q.trade_start_dates?.[trade];
          if (!entry) return false;
          const date = typeof entry === 'object' ? entry.date : entry;
          if (!date) return false;
          const d = parseISO(date);
          return isWithinInterval(d, { start: week.start, end: week.end });
        });
        return jobsInWeek.length;
      });

      const totalJobs = weeklyJobs.reduce((sum, count) => sum + count, 0);
      const peakWeek = Math.max(...weeklyJobs);
      const avgJobs = Math.round(totalJobs / weeks.length);

      let availabilityStatus;
      if (peakWeek >= 5) availabilityStatus = 'full';
      else if (peakWeek >= 3) availabilityStatus = 'limited';
      else availabilityStatus = 'available';

      return {
        contractor,
        weeklyJobs,
        totalJobs,
        peakWeek,
        avgJobs,
        availabilityStatus,
      };
    });
  }, [installers, quotes, weeks]);

  if (!installers || !quotes) {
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
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-blue-100">
            <Users className="w-5 h-5 text-blue-600" />
          </div>
          <div>
            <h3 className="font-semibold text-base">Contractor Availability by Trade</h3>
            <p className="text-xs text-muted-foreground">Next 4 weeks capacity planning</p>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex gap-4 text-xs">
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-full bg-emerald-400" />
          <span>Available (&lt;3 jobs/wk)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-full bg-amber-400" />
          <span>Limited (3-4 jobs/wk)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-3 h-3 rounded-full bg-red-400" />
          <span>Full (5+ jobs/wk)</span>
        </div>
      </div>

      {/* Contractor Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {contractorAvailability.map(({ contractor, weeklyJobs, peakWeek, avgJobs, availabilityStatus }) => {
          const config = AVAILABILITY_CONFIG[availabilityStatus];
          const StatusIcon = config.icon;
          const tradeColor = TRADE_COLORS[contractor.trade] || TRADE_COLORS.Labour;

          return (
            <Card key={contractor.id} className="p-4">
              <div className="flex items-start justify-between mb-3">
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm truncate">{contractor.name}</p>
                  <Badge variant="outline" className={`mt-1 text-xs ${tradeColor}`}>
                    {contractor.trade}
                  </Badge>
                </div>
                <div className={`flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${config.bg} ${config.color}`}>
                  <StatusIcon className="w-3.5 h-3.5" />
                  {config.label}
                </div>
              </div>

              {/* Weekly breakdown */}
              <div className="space-y-2">
                {weeks.map((week, idx) => {
                  const count = weeklyJobs[idx];
                  const isHigh = count >= 3;
                  return (
                    <div key={idx} className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">{week.label}</span>
                      <div className="flex items-center gap-2">
                        <div className="w-20 bg-muted rounded-full h-1.5">
                          <div
                            className={`h-1.5 rounded-full ${isHigh ? 'bg-amber-400' : 'bg-emerald-400'}`}
                            style={{ width: `${Math.min(count * 20, 100)}%` }}
                          />
                        </div>
                        <span className={`font-medium w-6 text-right ${isHigh ? 'text-amber-600' : 'text-emerald-600'}`}>
                          {count}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-3 pt-3 border-t flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Peak: {peakWeek}/wk</span>
                <span className="text-muted-foreground">Avg: {avgJobs}/wk</span>
              </div>
            </Card>
          );
        })}
      </div>

      {contractorAvailability.length === 0 && (
        <Card className="p-12 text-center">
          <Users className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="font-semibold text-foreground">No contractors found</p>
          <p className="text-sm text-muted-foreground mt-1">{subcontractor ? 'No installers found under your company.' : 'Add contractors in the Vendors section.'}</p>
        </Card>
      )}
    </div>
  );
}