import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, TrendingDown, Clock, ShieldAlert, DollarSign, CheckCircle2 } from 'lucide-react';
import { differenceInDays, parseISO } from 'date-fns';

function HealthMetric({ icon: Icon, label, value, sub, color, onClick, alert }) {
  return (
    <div
      onClick={onClick}
      className={`flex items-center gap-3 p-3 rounded-lg border ${alert ? 'border-rose-200 bg-rose-50' : 'border-border bg-card'} ${onClick ? 'cursor-pointer hover:shadow-sm transition-shadow' : ''}`}
    >
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${alert ? 'bg-rose-100' : 'bg-muted'}`}>
        <Icon className={`w-4 h-4 ${color}`} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`text-lg font-bold leading-tight ${color}`}>{value}</p>
        {sub && <p className="text-xs text-muted-foreground truncate">{sub}</p>}
      </div>
    </div>
  );
}

export default function ProactiveFinancialHealth() {
  const navigate = useNavigate();
  const today = new Date();

  const { data: soldQuotes = [] } = useQuery({
    queryKey: ['fin-health-sold'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 500),
  });

  const { data: reports = [] } = useQuery({
    queryKey: ['fin-health-reports'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 500),
  });

  const { data: restrictedInstallers = [] } = useQuery({
    queryKey: ['fin-health-restricted'],
    queryFn: () => base44.entities.Installer.filter({ is_restricted: true }),
  });

  const { data: expiredCreds = [] } = useQuery({
    queryKey: ['fin-health-expired-creds'],
    queryFn: () => base44.entities.VendorCredential.filter({ status: 'Expired' }),
  });

  const metrics = useMemo(() => {
    const reportMap = {};
    reports.forEach(r => { reportMap[r.quote_id] = r; });

    const active = soldQuotes.filter(q => q.is_active !== false);

    // Unsigned contracts
    const unsigned = active.filter(q => !q.signed_contract_url && !q.customer_signature);

    // Jobs with no payments received yet (no milestone dates)
    const noPayments = active.filter(q => {
      const r = reportMap[q.id] || {};
      return !r.payment_1_date && !r.payment_2_date && !r.payment_3_date;
    });

    // Stale sold jobs (sold > 30 days ago with no scheduling notified)
    const staleJobs = active.filter(q => {
      const daysOld = q.quote_date ? differenceInDays(today, parseISO(q.quote_date)) : 0;
      return daysOld > 30 && !q.scheduling_notified;
    });

    // Jobs with partial payments only (some milestones missing)
    const partialPayment = active.filter(q => {
      const r = reportMap[q.id] || {};
      const collected = [r.payment_1_date, r.payment_2_date, r.payment_3_date].filter(Boolean).length;
      return collected > 0 && collected < 3;
    });

    // Total receivable (sold - paid in full)
    const totalReceivable = active
      .filter(q => q.status !== 'Sold Paid in Full')
      .reduce((s, q) => s + (q.total || 0), 0);

    return { unsigned, noPayments, staleJobs, partialPayment, totalReceivable, restrictedInstallers, expiredCreds };
  }, [soldQuotes, reports, restrictedInstallers, expiredCreds]);

  const complianceIssues = metrics.restrictedInstallers.length + metrics.expiredCreds.length;
  const allGood = metrics.unsigned.length === 0 && metrics.noPayments.length === 0 && metrics.staleJobs.length === 0 && complianceIssues === 0;

  const fmt = (n) => new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(n);

  return (
    <Card className="p-5 mb-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Proactive Financial Health</h2>
          <p className="text-xs text-muted-foreground">Live risk signals across sold jobs</p>
        </div>
        {allGood && (
          <div className="flex items-center gap-1.5 text-emerald-600 text-xs font-medium">
            <CheckCircle2 className="w-4 h-4" /> All clear
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <HealthMetric
          icon={DollarSign}
          label="Outstanding Receivables"
          value={fmt(metrics.totalReceivable)}
          sub={`${soldQuotes.filter(q => q.status !== 'Sold Paid in Full').length} jobs`}
          color="text-blue-600"
          onClick={() => navigate('/payment-summary')}
        />
        <HealthMetric
          icon={PenLine_}
          label="Unsigned Contracts"
          value={metrics.unsigned.length}
          sub="Missing signature"
          color={metrics.unsigned.length > 0 ? 'text-rose-600' : 'text-emerald-600'}
          alert={metrics.unsigned.length > 0}
          onClick={() => navigate('/signed-contracts')}
        />
        <HealthMetric
          icon={Clock}
          label="No Payments Yet"
          value={metrics.noPayments.length}
          sub="Sold, $0 collected"
          color={metrics.noPayments.length > 0 ? 'text-amber-600' : 'text-emerald-600'}
          alert={metrics.noPayments.length > 5}
          onClick={() => navigate('/payment-summary')}
        />
        <HealthMetric
          icon={TrendingDown}
          label="Partial Collections"
          value={metrics.partialPayment.length}
          sub="Pending milestones"
          color="text-amber-600"
          onClick={() => navigate('/payment-summary')}
        />
        <HealthMetric
          icon={AlertTriangle}
          label="Stale Sold Jobs"
          value={metrics.staleJobs.length}
          sub=">30d, unscheduled"
          color={metrics.staleJobs.length > 0 ? 'text-amber-600' : 'text-emerald-600'}
          alert={metrics.staleJobs.length > 3}
          onClick={() => navigate('/scheduling')}
        />
        <HealthMetric
          icon={ShieldAlert}
          label="Compliance Flags"
          value={complianceIssues}
          sub={`${metrics.restrictedInstallers.length} restricted, ${metrics.expiredCreds.length} expired`}
          color={complianceIssues > 0 ? 'text-rose-600' : 'text-emerald-600'}
          alert={complianceIssues > 0}
          onClick={() => navigate('/payment-holds')}
        />
      </div>
    </Card>
  );
}

// inline alias to avoid import conflicts
const PenLine_ = ({ className }) => (
  <svg xmlns="http://www.w3.org/2000/svg" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
  </svg>
);