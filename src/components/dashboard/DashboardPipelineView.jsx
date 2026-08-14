import React from 'react';
import { Link } from 'react-router-dom';
import { Activity, FileText, DollarSign, ShieldCheck } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';

const STATUS_COLORS = {
  New: 'bg-blue-100 text-blue-700',
  Pending: 'bg-amber-100 text-amber-700',
  Sent: 'bg-violet-100 text-violet-700',
};

function MiniStat({ icon: Icon, label, value, accent }) {
  return (
    <div className="rounded-2xl border border-slate-200/70 bg-white p-4">
      <div className="flex items-center gap-3">
        <div className={`p-2 rounded-xl ${accent} shrink-0`}>
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider truncate">{label}</p>
          <p className="text-lg font-bold text-slate-800 truncate">{value}</p>
        </div>
      </div>
    </div>
  );
}

export default function DashboardPipelineView({ quotes = [], projectedRevenue = 0, pipelineValue = 0, pendingApprovals = 0 }) {
  const sorted = [...quotes].sort(
    (a, b) => new Date(b.updated_date || b.created_date || 0) - new Date(a.updated_date || a.created_date || 0)
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MiniStat icon={FileText} label="Open Quotes" value={quotes.length} accent="bg-blue-100 text-blue-700" />
        <MiniStat icon={DollarSign} label="Pipeline Value" value={formatCurrency(pipelineValue)} accent="bg-emerald-100 text-emerald-700" />
        <MiniStat icon={Activity} label="Projected Revenue" value={formatCurrency(projectedRevenue)} accent="bg-violet-100 text-violet-700" />
        <MiniStat
          icon={ShieldCheck}
          label="Pending Approvals"
          value={pendingApprovals}
          accent={pendingApprovals > 0 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}
        />
      </div>

      <div className="rounded-2xl border border-slate-200/70 bg-white overflow-hidden">
        <div className="flex items-center gap-2 px-5 py-3 border-b bg-slate-50/60">
          <span className="h-4 w-1 rounded-full bg-gradient-to-b from-orange-400 to-emerald-400" />
          <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">Open Pipeline</h2>
        </div>
        {sorted.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-10">No open quotes in the pipeline.</p>
        ) : (
          <div className="divide-y">
            {sorted.map(q => (
              <Link
                key={q.id}
                to={`/quote/${q.id}`}
                className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50 transition"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800 truncate">{q.customer_name}</p>
                  <p className="text-xs text-slate-500">
                    {q.quote_number} · {q.renovation_type}
                    {q.sales_rep_name ? ` · ${q.sales_rep_name}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[q.status] || 'bg-slate-100 text-slate-600'}`}>
                    {q.status}
                  </span>
                  <p className="text-sm font-bold text-slate-800">{formatCurrency(q.total || 0)}</p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}