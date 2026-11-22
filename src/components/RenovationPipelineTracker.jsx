import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Layers } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';

const STAGES = [
  { key: 'New',                   label: 'New',                  color: 'bg-gray-400',    text: 'text-gray-700',    light: 'bg-gray-50' },
  { key: 'In-progress',           label: 'In Progress',          color: 'bg-slate-400',   text: 'text-slate-700',   light: 'bg-slate-50' },
  { key: 'Sent',                  label: 'Sent',                 color: 'bg-blue-400',    text: 'text-blue-700',    light: 'bg-blue-50' },
  { key: 'Sold',                  label: 'Sold',                 color: 'bg-amber-400',   text: 'text-amber-700',   light: 'bg-amber-50' },
  { key: 'Sold Paid in Full',     label: 'Paid in Full',         color: 'bg-emerald-500', text: 'text-emerald-700', light: 'bg-emerald-50' },
  { key: 'Ready for Scheduling',  label: 'Ready to Schedule',    color: 'bg-purple-500',  text: 'text-purple-700',  light: 'bg-purple-50' },
];

export default function RenovationPipelineTracker({ quotes }) {
  const navigate = useNavigate();

  const stageData = STAGES.map(stage => {
    const stageQuotes = quotes.filter(q => q.status === stage.key);
    const totalValue = stageQuotes.reduce((sum, q) => sum + (q.total || 0), 0);
    return { ...stage, quotes: stageQuotes, count: stageQuotes.length, totalValue };
  });

  const totalQuotes = quotes.length;

  return (
    <Card className="p-6 mb-6">
      <div className="flex items-center gap-3 mb-5">
        <div className="p-2 rounded-lg bg-secondary/10">
          <Layers className="w-4 h-4 text-secondary" />
        </div>
        <div>
          <h2 className="text-sm font-semibold">Renovation Pipeline</h2>
          <p className="text-xs text-muted-foreground">{totalQuotes} active renovations across all stages</p>
        </div>
      </div>

      {/* Stage progress bar */}
      <div className="flex rounded-full overflow-hidden h-3 mb-6 gap-px bg-muted">
        {stageData.map(stage => (
          stage.count > 0 && (
            <div
              key={stage.key}
              className={`${stage.color} transition-all`}
              style={{ width: `${(stage.count / totalQuotes) * 100}%` }}
              title={`${stage.label}: ${stage.count}`}
            />
          )
        ))}
      </div>

      {/* Stage columns */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {stageData.map(stage => (
          <div key={stage.key} className={`rounded-xl ${stage.light} border border-transparent p-4`}>
            <div className="flex items-center gap-1.5 mb-2">
              <span className={`w-2 h-2 rounded-full ${stage.color}`} />
              <span className={`text-xs font-semibold ${stage.text}`}>{stage.label}</span>
            </div>
            <div className="text-2xl font-bold text-foreground">{stage.count}</div>
            <div className="text-xs text-muted-foreground mt-0.5">{formatCurrency(stage.totalValue)}</div>

            {/* Mini list of recent quotes */}
            {stage.quotes.length > 0 && (
              <div className="mt-3 space-y-1">
                {stage.quotes.slice(0, 3).map(q => (
                  <button
                    key={q.id}
                    onClick={() => navigate(`/quote/${q.id}`)}
                    className="w-full text-left truncate text-xs text-muted-foreground hover:text-foreground transition-colors hover:underline"
                  >
                    {q.customer_name}
                  </button>
                ))}
                {stage.quotes.length > 3 && (
                  <p className="text-xs text-muted-foreground/60">+{stage.quotes.length - 3} more</p>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}