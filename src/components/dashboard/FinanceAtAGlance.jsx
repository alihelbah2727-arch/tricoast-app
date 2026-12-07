import React, { useMemo } from 'react';
import { DollarSign, PackageSearch, FileText, ShieldCheck, BadgeCheck, BarChart2, Clock, AlertTriangle, Percent, Wallet } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { useAuth } from '@/lib/AuthContext';
import { useLanguage } from '@/lib/LanguageContext';

function StatCard({ label, value, sub, icon: Icon, color, to, onClick }) {
  const strVal = String(value);
  const valueSizeClass = strVal.length > 16 ? 'text-[20px]' : strVal.length > 12 ? 'text-[24px]' : strVal.length > 9 ? 'text-[28px]' : strVal.length > 7 ? 'text-[32px]' : 'text-[36px]';
  const isLink = !!to;
  const Wrapper = onClick ? 'div' : isLink ? 'a' : 'div';
  const wrapperProps = onClick ? { onClick, className: 'block cursor-pointer' }
    : isLink ? { href: to, className: 'block' }
    : { className: 'block' };
  return (
    <Wrapper {...wrapperProps}>
      <div className="group relative flex h-full flex-col justify-between gap-5 exec-panel p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#17243a]/45 hover:shadow-[0_18px_36px_-26px_rgba(23,36,58,0.65)]">
        <div className="flex items-start justify-between gap-3">
          <p className="exec-label truncate text-[#5b6577]">{label}</p>
          <Icon className="h-4 w-4 shrink-0 text-[#8a8f99] transition-colors group-hover:text-[#d95c2b]" />
        </div>
        <div className="min-w-0">
          <p className={`exec-head exec-stat-value ${valueSizeClass} leading-none tracking-tight text-[#17243a] break-words`}>{value}</p>
          {sub && <p className="mt-2.5 truncate text-[13px] text-[#5b6577]">{sub}</p>}
        </div>
      </div>
    </Wrapper>
  );
}

export default function FinanceAtAGlance({ soldQuotes, quoteReports, materialOrders, recentSold, financePaymentTotals }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const isContractAdmin = user?.role === 'contract_admin';
  const metrics = useMemo(() => {
    // Total sold revenue
    const totalRevenue = soldQuotes.reduce((s, q) => s + (q.subtotal || q.total || 0), 0);

    // Use server-side aggregate totals when available (accurate across all 3,365+
    // reports); fall back to client-side computation from the filtered quoteReports
    // list (only sold quotes' reports) for roles without the finance aggregates.
    const reports = Array.isArray(quoteReports) ? quoteReports : [];
    let outstandingPayments = financePaymentTotals?.outstandingPayments ?? 0;
    let unverifiedPaymentCount = financePaymentTotals?.unverifiedPaymentCount ?? 0;
    let collectedPayments = financePaymentTotals?.collectedPayments ?? 0;
    if (!financePaymentTotals) {
      reports.forEach(r => {
        let reportHasUnverified = false;
        [
          ['payment_1_amount', 'payment_1_verified'],
          ['payment_2_amount', 'payment_2_verified'],
          ['payment_3_amount', 'payment_3_verified'],
        ].forEach(([amt, ver]) => {
          const amount = r[amt] || 0;
          if (amount > 0) {
            if (!r[ver]) {
              outstandingPayments += amount;
              reportHasUnverified = true;
            } else {
              collectedPayments += amount;
            }
          }
        });
        if (reportHasUnverified) unverifiedPaymentCount += 1;
      });
    }

    // Average margin across sold jobs (price minus direct costs / price)
    const withMargin = soldQuotes.filter(q => q.total > 0);
    const avgMarginPct = withMargin.length
      ? Math.round(withMargin.reduce((s, q) => {
          const cost = (q.service_total || 0) + (q.material_total || 0);
          const margin = q.total > 0 ? ((q.total - cost) / q.total) * 100 : 0;
          return s + margin;
        }, 0) / withMargin.length)
      : 0;

    // Commissions payable — sold jobs where consultant not yet paid
    const unpaidCommissions = soldQuotes.filter(q => q.consultant_paid === false);
    const commissionsPayable = unpaidCommissions.reduce((s, q) => s + (q.commission_amount || 0), 0);

    // PO metrics
    const orders = Array.isArray(materialOrders) ? materialOrders : [];
    const incompletePOs = orders.filter(mo => mo.status === 'Incomplete');
    const pendingPOApprovals = orders.filter(mo => mo.approval_status === 'pending_approval');
    const orderedPOs = orders.filter(mo => mo.po_status === 'Ordered');
    const totalPOValue = orders.reduce((s, mo) => s + (mo.total_amount || 0), 0);

    // Declined payments needing reprocessing
    const declinedPayments = financePaymentTotals?.declinedPayments ?? reports.filter(r =>
      r.payment_1_status === 'Declined' || r.payment_2_status === 'Declined' || r.payment_3_status === 'Declined'
    ).length;

    return {
      totalRevenue,
      outstandingPayments,
      unverifiedPaymentCount,
      collectedPayments,
      avgMarginPct,
      soldCount: soldQuotes.length,
      commissionsPayable,
      unpaidCommissionsCount: unpaidCommissions.length,
      pendingPOApprovals: pendingPOApprovals.length,
      totalPOValue,
      declinedPayments,
    };
  }, [soldQuotes, quoteReports, materialOrders, financePaymentTotals]);

  return (
    <section>
      <div className="exec-section-head mb-5 flex items-center gap-3">
        <span className="block h-1 w-7 bg-[#d95c2b]" />
        <h2 className="exec-head text-[24px] tracking-[0.06em] text-[#17243a]">At a Glance</h2>
      </div>
      <div className="exec-kpi-grid grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Sold Revenue"
          value={formatCurrency(metrics.totalRevenue)}
          sub={t('dash.sub.soldJobs', { n: soldQuotes.length })}
          icon={DollarSign}
          color="bg-emerald-100 text-emerald-700"
          to="/finance"
        />
        <StatCard
          label="Outstanding Payments"
          value={formatCurrency(metrics.outstandingPayments)}
          sub={t('dash.sub.jobsUnverified', { n: metrics.unverifiedPaymentCount })}
          icon={Clock}
          color={metrics.outstandingPayments > 0 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}
          to="/payment-alerts"
        />
        <StatCard
          label="Commissions Payable"
          value={formatCurrency(metrics.commissionsPayable)}
          sub={t('dash.sub.unpaidConsultants', { n: metrics.unpaidCommissionsCount })}
          icon={BadgeCheck}
          color={metrics.commissionsPayable > 0 ? 'bg-purple-100 text-purple-700' : 'bg-slate-100 text-slate-600'}
          to="/finance"
        />
        <StatCard
          label="Pending PO Approvals"
          value={metrics.pendingPOApprovals}
          sub={metrics.pendingPOApprovals > 0 ? 'Needs approval' : 'All clear'}
          icon={ShieldCheck}
          color={metrics.pendingPOApprovals > 0 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}
          to="/purchasing"
        />
        <StatCard
          label="Collected Payments"
          value={formatCurrency(metrics.collectedPayments)}
          sub="Verified & banked"
          icon={Wallet}
          color="bg-emerald-100 text-emerald-700"
          to="/payment-summary"
        />
        <StatCard
          label="Avg Margin"
          value={`${metrics.avgMarginPct}%`}
          sub={t('dash.sub.soldJobs', { n: metrics.soldCount })}
          icon={Percent}
          color="bg-indigo-100 text-indigo-700"
          to={isContractAdmin ? undefined : '/reporting'}
        />
        <StatCard
          label="Total PO Value"
          value={formatCurrency(metrics.totalPOValue)}
          sub={t('dash.sub.purchaseOrders', { n: (materialOrders || []).length })}
          icon={DollarSign}
          color="bg-teal-100 text-teal-600"
          to="/finance"
        />
        <StatCard
          label="Declined Payments"
          value={metrics.declinedPayments}
          sub={metrics.declinedPayments > 0 ? 'Needs reprocessing' : 'None declined'}
          icon={AlertTriangle}
          color={metrics.declinedPayments > 0 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}
          to="/payment-holds"
        />
      </div>
    </section>
  );
}