import React from 'react';
import { Link } from 'react-router-dom';
import { Activity, FileText, DollarSign, ShieldCheck } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';

const STATUS_COLORS = {
  New: 'bg-[#f7f4ed] text-[#5b6577]',
  Pending: 'bg-[#f7f4ed] text-[#5b6577]',
  Sent: 'bg-[#f7f4ed] text-[#5b6577]',
};

function MiniStat({ icon: Icon, label, value, accent }) {
  return (
    <div className="exec-panel p-5">
      <div className="flex items-center gap-3">
        <span className="shrink-0 text-[#d95c2b]">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="exec-label truncate text-[#5b6577]">{label}</p>
          <p className="exec-head mt-1.5 truncate text-[22px] leading-none text-[#17243a]">{value}</p>
        </div>
      </div>
    </div>
  );
}

export default function DashboardPipelineView({ quotes = [], pipelineValue = 0, awaitingFinalPayment = 0, pendingApprovals = 0 }) {
  const sorted = [...quotes].sort(
    (a, b) => new Date(b.updated_date || b.created_date || 0) - new Date(a.updated_date || a.created_date || 0)
  );

  return (
    <div className="space-y-6">
      <div className="exec-kpi-grid grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat icon={FileText} label="Jobs in Pipeline" value={quotes.length} accent="bg-blue-100 text-blue-700" />
        <MiniStat icon={DollarSign} label="Pipeline Value" value={formatCurrency(pipelineValue)} accent="bg-emerald-100 text-emerald-700" />
        <MiniStat icon={Activity} label="Awaiting Final Payment" value={awaitingFinalPayment} accent="bg-violet-100 text-violet-700" />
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
          <h2 className="exec-head text-[20px] tracking-[0.06em] text-[#17243a]">Sold Jobs in Pipeline</h2>
          <span className="text-[12px] text-[#5b6577]">Sold, not yet Paid in Full</span>
        </div>
        {sorted.length === 0 ? (
          <p className="px-6 py-10 text-center text-[13px] text-[#5b6577]">No sold jobs waiting to be completed.</p>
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
                    {q.sales_rep_name ? ` · ${q.sales_rep_name}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="exec-label border border-[#e7dfd1] bg-[#f7f4ed] px-2 py-1 text-[#5b6577]">
                    {q.status}
                  </span>
                  <p className="exec-head text-[15px] text-[#17243a]">{formatCurrency(q.subtotal || q.total || 0)}</p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}