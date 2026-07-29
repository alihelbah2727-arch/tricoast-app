import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { BarChart3, Clock, CheckCircle2, Briefcase, Star, TrendingUp } from 'lucide-react';

const TRADE_COLORS = {
  Labour: 'bg-slate-100 text-slate-700 border-slate-200',
  Plumbing: 'bg-blue-50 text-blue-700 border-blue-200',
  Electrical: 'bg-amber-50 text-amber-700 border-amber-200',
  HVAC: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Tile: 'bg-purple-50 text-purple-700 border-purple-200',
  Carpentry: 'bg-orange-50 text-orange-700 border-orange-200',
};

function QualityStars({ pct }) {
  const filled = Math.round((pct / 100) * 5);
  return (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: 5 }, (_, i) => (
        <Star
          key={i}
          className={`w-3.5 h-3.5 ${i < filled ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/30'}`}
        />
      ))}
      <span className="ml-1 text-xs text-muted-foreground">{pct}%</span>
    </div>
  );
}

export default function InstallerPerformanceDashboard({ installers, contractorEmail }) {
  const { data: workLogs = [], isLoading: loadingLogs } = useQuery({
    queryKey: ['all-work-logs', contractorEmail],
    queryFn: () => base44.entities.WorkLog.filter({ contractor_email: contractorEmail }, '-work_date', 500),
    enabled: !!contractorEmail,
  });

  const { data: checklists = [], isLoading: loadingChecklists } = useQuery({
    queryKey: ['all-checklists', contractorEmail],
    queryFn: () => base44.entities.JobChecklist.filter({ contractor_email: contractorEmail }, '-created_date', 500),
    enabled: !!contractorEmail,
  });

  const installerStats = useMemo(() => {
    return installers.map(installer => {
      // Work logs attributed to this installer by name match on contractor_name
      const myLogs = workLogs.filter(l =>
        l.contractor_name?.toLowerCase() === installer.name.toLowerCase()
      );

      // Unique jobs this installer logged hours on
      const jobIds = [...new Set(myLogs.map(l => l.quote_id).filter(Boolean))];
      const totalJobs = jobIds.length;
      const totalHours = myLogs.reduce((sum, l) => sum + (l.hours || 0), 0);
      const avgHoursPerJob = totalJobs > 0 ? totalHours / totalJobs : 0;

      // Checklist quality: avg completion % across all checklists for their jobs
      const myChecklists = checklists.filter(c => jobIds.includes(c.quote_id));
      let avgQuality = 0;
      if (myChecklists.length > 0) {
        const totalPct = myChecklists.reduce((sum, c) => {
          const items = c.items || [];
          if (!items.length) return sum;
          const done = items.filter(i => i.completed).length;
          return sum + Math.round((done / items.length) * 100);
        }, 0);
        avgQuality = Math.round(totalPct / myChecklists.length);
      }

      // Speed rating: flag jobs with low hours as "fast"
      let speedLabel = '—';
      let speedColor = 'text-muted-foreground';
      if (totalJobs > 0) {
        if (avgHoursPerJob < 20) { speedLabel = 'Fast'; speedColor = 'text-emerald-600'; }
        else if (avgHoursPerJob < 40) { speedLabel = 'Average'; speedColor = 'text-amber-600'; }
        else { speedLabel = 'Extended'; speedColor = 'text-red-500'; }
      }

      return { installer, totalJobs, totalHours, avgHoursPerJob, avgQuality, speedLabel, speedColor, myChecklists };
    });
  }, [installers, workLogs, checklists]);

  const isLoading = loadingLogs || loadingChecklists;

  // Overall summary stats
  const totalJobsAll = installerStats.reduce((s, i) => s + i.totalJobs, 0);
  const totalHoursAll = installerStats.reduce((s, i) => s + i.totalHours, 0);
  const avgQualityAll = installerStats.length > 0
    ? Math.round(installerStats.filter(i => i.myChecklists.length > 0).reduce((s, i) => s + i.avgQuality, 0) /
        (installerStats.filter(i => i.myChecklists.length > 0).length || 1))
    : 0;

  if (isLoading) {
    return (
      <div className="space-y-3 animate-pulse">
        <div className="h-20 bg-muted rounded-xl" />
        <div className="h-40 bg-muted rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2">
        <div className="p-2 rounded-lg bg-indigo-100">
          <BarChart3 className="w-5 h-5 text-indigo-600" />
        </div>
        <div>
          <h3 className="font-semibold text-base">Installer Performance</h3>
          <p className="text-xs text-muted-foreground">Based on work logs and job checklists</p>
        </div>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border px-4 py-3 bg-indigo-50 border-indigo-200">
          <div className="flex items-center gap-1.5 mb-1">
            <Briefcase className="w-3.5 h-3.5 text-indigo-600" />
            <span className="text-xs font-medium text-indigo-700">Total Jobs</span>
          </div>
          <p className="text-2xl font-bold text-indigo-700">{totalJobsAll}</p>
          <p className="text-xs text-indigo-600 opacity-70">across all installers</p>
        </div>
        <div className="rounded-xl border px-4 py-3 bg-purple-50 border-purple-200">
          <div className="flex items-center gap-1.5 mb-1">
            <Clock className="w-3.5 h-3.5 text-purple-600" />
            <span className="text-xs font-medium text-purple-700">Total Hours</span>
          </div>
          <p className="text-2xl font-bold text-purple-700">{totalHoursAll.toFixed(0)}</p>
          <p className="text-xs text-purple-600 opacity-70">logged combined</p>
        </div>
        <div className="rounded-xl border px-4 py-3 bg-amber-50 border-amber-200">
          <div className="flex items-center gap-1.5 mb-1">
            <Star className="w-3.5 h-3.5 text-amber-600" />
            <span className="text-xs font-medium text-amber-700">Avg Quality</span>
          </div>
          <p className="text-2xl font-bold text-amber-700">{avgQualityAll}%</p>
          <p className="text-xs text-amber-600 opacity-70">checklist completion</p>
        </div>
      </div>

      {/* Per-installer cards */}
      {installerStats.length === 0 ? (
        <Card className="p-10 text-center">
          <BarChart3 className="w-9 h-9 text-muted-foreground mx-auto mb-2" />
          <p className="font-semibold text-foreground">No installers found</p>
          <p className="text-sm text-muted-foreground mt-1">Add installers to your company profile to see performance stats.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {installerStats.map(({ installer, totalJobs, totalHours, avgHoursPerJob, avgQuality, speedLabel, speedColor }) => (
            <Card key={installer.id} className="p-4 space-y-3">
              {/* Name + trade */}
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-semibold text-sm">{installer.name}</p>
                  <Badge variant="outline" className={`mt-1 text-xs ${TRADE_COLORS[installer.trade] || TRADE_COLORS.Labour}`}>
                    {installer.trade}
                  </Badge>
                </div>
                {totalJobs === 0 && (
                  <span className="text-xs text-muted-foreground italic">No logs yet</span>
                )}
              </div>

              {/* Stat grid */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-muted/40 rounded-lg py-2 px-1">
                  <p className="text-lg font-bold text-foreground">{totalJobs}</p>
                  <p className="text-xs text-muted-foreground">Jobs</p>
                </div>
                <div className="bg-muted/40 rounded-lg py-2 px-1">
                  <p className="text-lg font-bold text-foreground">{totalHours.toFixed(0)}</p>
                  <p className="text-xs text-muted-foreground">Hours</p>
                </div>
                <div className="bg-muted/40 rounded-lg py-2 px-1">
                  <p className="text-lg font-bold text-foreground">{avgHoursPerJob > 0 ? avgHoursPerJob.toFixed(1) : '—'}</p>
                  <p className="text-xs text-muted-foreground">Avg hrs/job</p>
                </div>
              </div>

              {/* Speed + Quality */}
              <div className="flex items-center justify-between pt-1 border-t">
                <div className="flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">Speed:</span>
                  <span className={`text-xs font-semibold ${speedColor}`}>{speedLabel}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Quality:</span>
                  {totalJobs > 0 ? <QualityStars pct={avgQuality} /> : <span className="text-xs text-muted-foreground">—</span>}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}