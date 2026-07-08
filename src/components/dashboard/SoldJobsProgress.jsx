import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { ArrowRight, CheckCircle2, Clock, AlertTriangle, Package, CalendarClock, FileCheck } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';

// Derive a simple stage + progress % from quote fields + its report
function getJobStage(quote, report) {
  const hasTradeDates = quote.trade_start_dates && Object.keys(quote.trade_start_dates).length > 0;
  const materialsReady = quote.materials_completion_notified;
  const schedulingReady = quote.scheduling_ready;
  const docComplete = quote.documentation_status === 'complete';
  const isPaidInFull = quote.status === 'Sold Paid in Full';
  const calledConfirmed = quote.called_confirmed_start;
  const calledTentative = quote.called_tentative_start;

  const p1Verified = report?.payment_1_verified;
  const p2Verified = report?.payment_2_verified;
  const p3Verified = report?.payment_3_verified;

  if (isPaidInFull && docComplete) {
    return { label: 'Completed', color: 'bg-emerald-500', textColor: 'text-emerald-700', bg: 'bg-emerald-50', pct: 100 };
  }
  if (isPaidInFull || p3Verified) {
    return { label: 'Paid in Full', color: 'bg-emerald-400', textColor: 'text-emerald-700', bg: 'bg-emerald-50', pct: 90 };
  }
  if (p2Verified) {
    if (hasTradeDates && materialsReady) {
      if (calledConfirmed) return { label: 'In Progress – Start Confirmed', color: 'bg-blue-600', textColor: 'text-blue-700', bg: 'bg-blue-50', pct: 82 };
      if (calledTentative) return { label: 'In Progress – Tentative Start', color: 'bg-blue-400', textColor: 'text-blue-700', bg: 'bg-blue-50', pct: 78 };
      return { label: 'In Progress', color: 'bg-blue-500', textColor: 'text-blue-700', bg: 'bg-blue-50', pct: 75 };
    }
    if (hasTradeDates) {
      if (calledConfirmed) return { label: 'Scheduled – Start Confirmed', color: 'bg-indigo-600', textColor: 'text-indigo-700', bg: 'bg-indigo-50', pct: 70 };
      if (calledTentative) return { label: 'Scheduled – Tentative Call Done', color: 'bg-indigo-400', textColor: 'text-indigo-700', bg: 'bg-indigo-50', pct: 67 };
      return { label: 'Scheduled', color: 'bg-indigo-500', textColor: 'text-indigo-700', bg: 'bg-indigo-50', pct: 65 };
    }
    if (materialsReady) {
      return { label: 'Materials Ready', color: 'bg-teal-500', textColor: 'text-teal-700', bg: 'bg-teal-50', pct: 55 };
    }
    if (schedulingReady) {
      return { label: 'Ready to Schedule', color: 'bg-amber-500', textColor: 'text-amber-700', bg: 'bg-amber-50', pct: 50 };
    }
    return { label: 'Payment 2 Verified', color: 'bg-violet-400', textColor: 'text-violet-700', bg: 'bg-violet-50', pct: 45 };
  }
  if (p1Verified) {
    if (hasTradeDates && materialsReady) {
      if (calledConfirmed) return { label: 'In Progress – Start Confirmed', color: 'bg-blue-600', textColor: 'text-blue-700', bg: 'bg-blue-50', pct: 62 };
      if (calledTentative) return { label: 'In Progress – Tentative Start', color: 'bg-blue-400', textColor: 'text-blue-700', bg: 'bg-blue-50', pct: 58 };
      return { label: 'In Progress', color: 'bg-blue-500', textColor: 'text-blue-700', bg: 'bg-blue-50', pct: 55 };
    }
    if (hasTradeDates) {
      if (calledConfirmed) return { label: 'Scheduled – Start Confirmed', color: 'bg-indigo-600', textColor: 'text-indigo-700', bg: 'bg-indigo-50', pct: 50 };
      if (calledTentative) return { label: 'Scheduled – Tentative Call Done', color: 'bg-indigo-400', textColor: 'text-indigo-700', bg: 'bg-indigo-50', pct: 47 };
      return { label: 'Scheduled', color: 'bg-indigo-500', textColor: 'text-indigo-700', bg: 'bg-indigo-50', pct: 45 };
    }
    if (materialsReady) {
      return { label: 'Materials Ready', color: 'bg-teal-500', textColor: 'text-teal-700', bg: 'bg-teal-50', pct: 40 };
    }
    if (schedulingReady) {
      return { label: 'Ready to Schedule', color: 'bg-amber-500', textColor: 'text-amber-700', bg: 'bg-amber-50', pct: 35 };
    }
    return { label: 'Payment 1 Verified', color: 'bg-violet-500', textColor: 'text-violet-700', bg: 'bg-violet-50', pct: 25 };
  }
  // No payment verified yet
  if (quote.rep_signature && quote.customer_signature) {
    return { label: 'Contract Signed', color: 'bg-cyan-500', textColor: 'text-cyan-700', bg: 'bg-cyan-50', pct: 18 };
  }
  if (quote.rep_signature && !quote.customer_signature) {
    return { label: 'Awaiting Customer Signature', color: 'bg-orange-400', textColor: 'text-orange-700', bg: 'bg-orange-50', pct: 14 };
  }
  return { label: 'Pending 1st Payment', color: 'bg-slate-400', textColor: 'text-slate-600', bg: 'bg-slate-50', pct: 10 };
}

function JobProgressRow({ quote, report, onClick }) {
  const stage = getJobStage(quote, report);
  const hasTradeDates = quote.trade_start_dates && Object.keys(quote.trade_start_dates).length > 0;
  const nextDate = hasTradeDates
    ? Object.values(quote.trade_start_dates).sort()[0]
    : null;

  return (
    <div
      className="flex items-center gap-4 p-3 rounded-lg hover:bg-muted/40 cursor-pointer transition-colors border"
      onClick={onClick}
    >
      {/* Customer & quote info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm font-semibold truncate">{quote.customer_name}</p>
          {quote.quote_number && (
            <span className="text-xs text-muted-foreground shrink-0">#{quote.quote_number}</span>
          )}
        </div>
        <p className="text-xs text-muted-foreground truncate mt-0.5">
          {quote.renovation_type}{quote.sales_rep_name ? ` · ${quote.sales_rep_name}` : ''}
        </p>
        {nextDate && (
          <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
            <CalendarClock className="w-3 h-3 shrink-0" />
            Trade starts {new Date(nextDate).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}
          </p>
        )}
      </div>

      {/* Progress bar + stage */}
      <div className="w-36 shrink-0 hidden sm:block">
        <div className="flex items-center justify-between mb-1">
          <span className={`text-xs font-medium ${stage.textColor}`}>{stage.label}</span>
          <span className="text-xs text-muted-foreground">{stage.pct}%</span>
        </div>
        <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
          <div className={`h-full rounded-full transition-all ${stage.color}`} style={{ width: `${stage.pct}%` }} />
        </div>
      </div>

      {/* Total */}
      <div className="text-right shrink-0">
        <p className="text-sm font-bold">{formatCurrency(quote.total || 0)}</p>
        <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${stage.bg} ${stage.textColor} sm:hidden`}>{stage.label}</span>
      </div>

      <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0" />
    </div>
  );
}

export default function SoldJobsProgress({ soldQuotes = [], quoteReports = [] }) {
  const navigate = useNavigate();

  // Build a map of quote_id -> report for O(1) lookup
  const reportsByQuoteId = useMemo(() => {
    const map = {};
    quoteReports.forEach(r => { if (r.quote_id) map[r.quote_id] = r; });
    return map;
  }, [quoteReports]);

  const getReport = (quote) => reportsByQuoteId[quote.id] || null;
  const [selectedStage, setSelectedStage] = useState(null);

  // Stage summary counts
  const stageCounts = useMemo(() => soldQuotes.reduce((acc, q) => {
    const stage = getJobStage(q, getReport(q)).label;
    acc[stage] = (acc[stage] || 0) + 1;
    return acc;
  }, {}), [soldQuotes, reportsByQuoteId]);

  const filterByStage = (quotes) => selectedStage
    ? quotes.filter(q => getJobStage(q, getReport(q)).label === selectedStage)
    : quotes;

  // Only show active (non-paid-in-full) jobs, sorted by stage progress ascending (most behind first)
  const activeJobs = filterByStage(
    soldQuotes.filter(q => q.status === 'Sold')
      .sort((a, b) => getJobStage(a, getReport(a)).pct - getJobStage(b, getReport(b)).pct)
  );

  const completedJobs = filterByStage(soldQuotes.filter(q => q.status === 'Sold Paid in Full'));

  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Job Progress</h2>
        <button
          onClick={() => navigate('/scheduling')}
          className="text-xs text-primary hover:underline flex items-center gap-1"
        >
          View Scheduling <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {/* Stage filter pills */}
      <div className="flex flex-wrap gap-2 mb-4">
        <button
          onClick={() => setSelectedStage(null)}
          className={`text-xs px-2.5 py-1 rounded-full font-medium transition-colors ${!selectedStage ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'}`}
        >
          All ({soldQuotes.length})
        </button>
        {Object.entries(stageCounts).map(([label, count]) => (
          <button
            key={label}
            onClick={() => setSelectedStage(selectedStage === label ? null : label)}
            className={`text-xs px-2.5 py-1 rounded-full font-medium transition-colors ${selectedStage === label ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'}`}
          >
            {label}: {count}
          </button>
        ))}
      </div>

      {soldQuotes.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">No active sold jobs.</Card>
      ) : (
        <Card className="divide-y overflow-hidden">
          {activeJobs.length > 0 && (
            <div>
              <div className="px-3 py-2 bg-muted/30">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Active Jobs ({activeJobs.length})</p>
              </div>
              <div className="p-2 space-y-1">
                {activeJobs.map(q => (
                  <JobProgressRow key={q.id} quote={q} report={getReport(q)} onClick={() => navigate(`/quote/${q.id}`)} />
                ))}
              </div>
            </div>
          )}
          {completedJobs.length > 0 && (
            <div>
              <div className="px-3 py-2 bg-muted/30">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Paid in Full ({completedJobs.length})</p>
              </div>
              <div className="p-2 space-y-1">
                {completedJobs.slice(0, 5).map(q => (
                  <JobProgressRow key={q.id} quote={q} report={getReport(q)} onClick={() => navigate(`/quote/${q.id}`)} />
                ))}
                {completedJobs.length > 5 && (
                  <p className="text-xs text-muted-foreground text-center py-2">+{completedJobs.length - 5} more</p>
                )}
              </div>
            </div>
          )}
        </Card>
      )}
    </section>
  );
}