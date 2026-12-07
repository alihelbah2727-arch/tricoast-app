import React from 'react';
import { Link } from 'react-router-dom';
import { Activity, FileText, DollarSign, ShieldCheck } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { formatPersonName } from '@/lib/displayName';
import { useLanguage } from '@/lib/LanguageContext';

const STATUS_COLORS = {
  New: 'bg-[#f7f4ed] text-[#5b6577]',
  Pending: 'bg-[#f7f4ed] text-[#5b6577]',
  Sent: 'bg-[#f7f4ed] text-[#5b6577]',
};

function MiniStat({ icon: Icon, label, value, sub, accent }) {
  return (
    <div className="exec-panel p-5">
      <div className="flex items-center gap-3">
        <span className="shrink-0 text-[#d95c2b]">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="exec-label truncate text-[#5b6577]">{label}</p>
          <p className="exec-head mt-1.5 truncate text-[22px] leading-none text-[#17243a]">{value}</p>
          {sub && <p className="mt-1.5 truncate text-[12px] text-[#5b6577]">{sub}</p>}
        </div>
      </div>
    </div>
  );
}

export default function DashboardPipelineView({ quotes = [], projectedRevenue = 0, pipelineValue = null, pipelineCount = null, pendingApprovals = 0 }) {
  const { t } = useLanguage();
  const sorted = [...quotes].sort(
    (a, b) => new Date(b.updated_date || b.created_date || b.date || 0) - new Date(a.updated_date || a.created_date || a.date || 0)
  );

  return (
    <div className="space-y-6">
      <div className="exec-kpi-grid grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat icon={FileText} label="Pipeline Jobs" value={quotes.length} accent="bg-blue-100 text-blue-700" />
        <MiniStat
          icon={DollarSign}
          label="Pipeline (Sold)"
          value={pipelineValue == null ? '—' : formatCurrency(pipelineValue)}
          sub={pipelineCount != null ? t('dash.pipeline.jobsInProgress', { n: pipelineCount }) : undefined}
          accent="bg-emerald-100 text-emerald-700"
        />
        <MiniStat icon={Activity} label="Projected Revenue" value={formatCurrency(projectedRevenue)} accent="bg-violet-100 text-violet-700" />
        <MiniStat
          icon={ShieldCheck}
          label="Pending Approvals"
          value={pendingApprovals}
          accent={pendingApprovals > 0 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}
        />
      </div>

      <div className="exec-panel overflow-hidden">
        <div className="flex items-center gap-3 border-b border-[#e7dfd1] px-6 py-4">
          <span className="block h-1 w-7 bg-[#d95c2b]" />
          <h2 className="exec-head text-[20px] tracking-[0.06em] text-[#17243a]">Pipeline — Payment 1 &amp; 2 Collected</h2>
        </div>
        {sorted.length === 0 ? (
          <p className="px-6 py-10 text-center text-[13px] text-[#5b6577]">No sold jobs in the pipeline (Payment 1 &amp; 2 collected, Payment 3 not yet collected).</p>
        ) : (
          <div>
            {sorted.map(q => (
              <Link
                key={q.id}
                to={`/quote/${q.id}`}
                className="flex items-center justify-between gap-3 border-b border-[#e7dfd1] px-6 py-3.5 transition last:border-b-0 hover:bg-[#f7f4ed]"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-[#17243a]">{q.customer_name}</p>
                  <p className="text-[12px] text-[#5b6577]">
                    {q.quote_number} · {q.renovation_type}
                    {q.sales_rep_name ? ` · ${formatPersonName(q.sales_rep_name)}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="exec-label border border-[#e7dfd1] bg-[#f7f4ed] px-2 py-1 text-[#5b6577]">
                    {q.status}
                  </span>
                  <p className="exec-head text-[15px] text-[#17243a]">{formatCurrency(q.amount ?? q.total ?? 0)}</p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}