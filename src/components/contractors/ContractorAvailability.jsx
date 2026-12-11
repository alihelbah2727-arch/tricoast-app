import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar, Users, CheckCircle2, Clock, AlertCircle, Pencil, TrendingUp, Briefcase, Star, BarChart3 } from 'lucide-react';
import AvailabilityOverrideDialog from '@/components/contractors/AvailabilityOverrideDialog';
import InstallerPerformanceDashboard from '@/components/contractors/InstallerPerformanceDashboard';
import { format, addWeeks, startOfWeek, endOfWeek, isWithinInterval, parseISO } from 'date-fns';
import { collectAllPages } from '@/lib/kpiPaging';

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
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('availability'); // 'availability' | 'performance'
  const [overrideDialog, setOverrideDialog] = useState(null); // { installerName, currentOverride }
  // Build installer list directly from the subcontractor record (no separate Installer entity needed)
  const installers = useMemo(() => {
    if (!subcontractor) return [];
    const list = [];
    if (subcontractor.installer_name) {
      list.push({ id: 'primary', name: subcontractor.installer_name, trade: subcontractor.installer_trade || 'Labour' });
    }
    (subcontractor.installers || []).forEach((i, idx) => {
      if (i.name && !list.find(x => x.name === i.name)) {
        list.push({ id: `inst-${idx}`, name: i.name, trade: i.trade || 'Labour' });
      }
    });
    return list;
  }, [subcontractor]);

  // Only sold, active jobs feed the availability counts, and the whole matching
  // set is walked so a week's count never stops at the first page.
  const { data: quotes } = useQuery({
    queryKey: ['all-sold-quotes'],
    queryFn: () => collectAllPages((cursor, pageSize) => base44.entities.Quote.filter(
      { status: { $in: ['Sold', 'Sold Paid in Full'] }, is_active: { $ne: false } },
      { limit: pageSize, ...(cursor ? { cursor } : {}) },
    )).then((result) => result.items),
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
    if (!quotes) return [];

    const soldQuotes = quotes.filter(q => 
      ['Sold', 'Sold Paid in Full'].includes(q.status) && q.is_active !== false
    );

    const overrides = subcontractor?.availability_overrides || {};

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

      let autoStatus;
      if (peakWeek >= 5) autoStatus = 'full';
      else if (peakWeek >= 3) autoStatus = 'limited';
      else autoStatus = 'available';

      // Check for a manual override (respect expiry date)
      const override = overrides[contractor.name];
      let availabilityStatus = autoStatus;
      let isManualOverride = false;
      if (override?.status) {
        const expired = override.expires_at && new Date(override.expires_at) < new Date();
        if (!expired) {
          availabilityStatus = override.status;
          isManualOverride = true;
        }
      }

      return {
        contractor,
        weeklyJobs,
        totalJobs,
        peakWeek,
        avgJobs,
        availabilityStatus,
        isManualOverride,
        override: isManualOverride ? override : null,
      };
    });
  }, [installers, quotes, weeks, subcontractor]);

  if (!quotes) {
    return (
      <Card className="p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-6 bg-muted rounded w-1/3" />
          <div className="h-20 bg-muted rounded" />
        </div>
      </Card>
    );
  }

  const available = contractorAvailability.filter(c => c.availabilityStatus === 'available').length;
  const limited = contractorAvailability.filter(c => c.availabilityStatus === 'limited').length;
  const full = contractorAvailability.filter(c => c.availabilityStatus === 'full').length;
  const totalJobsAll = contractorAvailability.reduce((sum, c) => sum + c.totalJobs, 0);
  const busiestInstaller = contractorAvailability.reduce((best, c) => (!best || c.totalJobs > best.totalJobs ? c : best), null);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-blue-100">
            <Users className="w-5 h-5 text-blue-600" />
          </div>
          <div>
            <h3 className="font-semibold text-base">Installer Management</h3>
            <p className="text-xs text-muted-foreground">Availability & performance tracking</p>
          </div>
        </div>
        {/* Tab switcher */}
        <div className="flex gap-1 p-1 bg-muted rounded-lg">
          <button
            onClick={() => setTab('availability')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${tab === 'availability' ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <Users className="w-3.5 h-3.5" /> Availability
          </button>
          <button
            onClick={() => setTab('performance')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${tab === 'performance' ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          >
            <BarChart3 className="w-3.5 h-3.5" /> Performance
          </button>
        </div>
      </div>

      {tab === 'performance' && (
        <InstallerPerformanceDashboard
          installers={installers}
          contractorEmail={subcontractor?.email || subcontractor?.contacts?.[0]?.email}
        />
      )}

      {tab === 'availability' && <>
        {/* Metrics Strip */}
        {contractorAvailability.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border px-4 py-3 bg-emerald-50 border-emerald-200">
              <div className="flex items-center gap-1.5 mb-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-xs font-medium text-emerald-700">Available</span>
              </div>
              <p className="text-2xl font-bold text-emerald-700">{available}</p>
              <p className="text-xs text-emerald-600 opacity-70">of {installers.length} installers</p>
            </div>
            <div className="rounded-xl border px-4 py-3 bg-amber-50 border-amber-200">
              <div className="flex items-center gap-1.5 mb-1">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                <span className="text-xs font-medium text-amber-700">Limited</span>
              </div>
              <p className="text-2xl font-bold text-amber-700">{limited}</p>
              <p className="text-xs text-amber-600 opacity-70">high demand</p>
            </div>
            <div className="rounded-xl border px-4 py-3 bg-red-50 border-red-200">
              <div className="flex items-center gap-1.5 mb-1">
                <AlertCircle className="w-3.5 h-3.5 text-red-600" />
                <span className="text-xs font-medium text-red-700">Fully Booked</span>
              </div>
              <p className="text-2xl font-bold text-red-700">{full}</p>
              <p className="text-xs text-red-600 opacity-70">unavailable</p>
            </div>
            <div className="rounded-xl border px-4 py-3 bg-blue-50 border-blue-200">
              <div className="flex items-center gap-1.5 mb-1">
                <TrendingUp className="w-3.5 h-3.5 text-blue-600" />
                <span className="text-xs font-medium text-blue-700">Busiest</span>
              </div>
              <p className="text-sm font-bold text-blue-700 truncate">{busiestInstaller?.contractor.name || '—'}</p>
              <p className="text-xs text-blue-600 opacity-70">{busiestInstaller ? `${busiestInstaller.totalJobs} jobs (4 wks)` : 'no data'}</p>
            </div>
          </div>
        )}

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
          {contractorAvailability.map(({ contractor, weeklyJobs, peakWeek, avgJobs, availabilityStatus, isManualOverride, override }) => {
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
                  <div className="flex items-center gap-2">
                    <div className={`flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${config.bg} ${config.color}`}>
                      <StatusIcon className="w-3.5 h-3.5" />
                      {config.label}
                      {isManualOverride && <span className="ml-1 opacity-60">(manual)</span>}
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-foreground"
                      onClick={() => setOverrideDialog({ installerName: contractor.name, currentOverride: override })}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
                {isManualOverride && override?.reason && (
                  <p className="text-xs text-muted-foreground italic mb-2 px-1">"{override.reason}"</p>
                )}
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
      </>}

      {overrideDialog && (
        <AvailabilityOverrideDialog
          open={!!overrideDialog}
          onClose={() => setOverrideDialog(null)}
          subcontractor={subcontractor}
          installerName={overrideDialog.installerName}
          currentOverride={overrideDialog.currentOverride}
          onSaved={() => queryClient.invalidateQueries({ queryKey: ['subcontractor-for-user'] })}
        />
      )}
    </div>
  );
}