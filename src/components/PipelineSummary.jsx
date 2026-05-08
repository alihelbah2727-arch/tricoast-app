import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatCurrency } from '@/lib/quoteUtils';

const STAGES = [
  { key: 'New',                  label: 'New',              color: 'bg-gray-400',    text: 'text-gray-700',    light: 'bg-gray-50' },
  { key: 'Pending',               label: 'Pending',          color: 'bg-amber-400',   text: 'text-amber-700',   light: 'bg-amber-50' },
  { key: 'Sent',                 label: 'Sent',             color: 'bg-blue-400',    text: 'text-blue-700',    light: 'bg-blue-50' },
  { key: 'Sold',                 label: 'Sold',             color: 'bg-amber-400',   text: 'text-amber-700',   light: 'bg-amber-50' },
  { key: 'Ready for Scheduling', label: 'Ready to Schedule',color: 'bg-purple-500',  text: 'text-purple-700',  light: 'bg-purple-50' },
  { key: 'Sold Paid in Full',    label: 'Paid in Full',     color: 'bg-emerald-500', text: 'text-emerald-700', light: 'bg-emerald-50' },
];

export default function PipelineSummary({ quotes, showDetails = true }) {
  const navigate = useNavigate();
  const [selectedStage, setSelectedStage] = useState(null);
  const total = quotes.length;

  const stageData = STAGES.map(stage => {
    const stageQuotes = quotes.filter(q => q.status === stage.key);
    const totalValue = stageQuotes.reduce((sum, q) => sum + (q.total || 0), 0);
    return { ...stage, quotes: stageQuotes, count: stageQuotes.length, totalValue };
  });

  if (total === 0) return null;

  return (
    <Card className="p-6 mb-6">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h2 className="text-sm font-semibold">Quote Pipeline</h2>
          <p className="text-xs text-muted-foreground">{total} total quotes across all stages</p>
        </div>
      </div>

      {/* Stacked progress bar */}
      <div className="flex rounded-full overflow-hidden h-3 mb-6 gap-px bg-muted">
        {stageData.map(stage =>
          stage.count > 0 ? (
            <div
              key={stage.key}
              className={`${stage.color} transition-all`}
              style={{ width: `${(stage.count / total) * 100}%` }}
              title={`${stage.label}: ${stage.count}`}
            />
          ) : null
        )}
      </div>

      {/* Stage columns */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {stageData.map(stage => (
          <div
            key={stage.key}
            onClick={() => stage.count > 0 && setSelectedStage(stage)}
            className={`rounded-xl ${stage.light} border border-transparent p-4 ${stage.count > 0 ? 'cursor-pointer hover:shadow-md hover:border-current/20 transition-all' : ''}`}
          >
            <div className="flex items-center gap-1.5 mb-2">
              <span className={`w-2 h-2 rounded-full ${stage.color}`} />
              <span className={`text-xs font-semibold ${stage.text}`}>{stage.label}</span>
            </div>
            <div className="text-2xl font-bold text-foreground">{stage.count}</div>
            {showDetails && (
              <div className="text-xs text-muted-foreground mt-0.5">{formatCurrency(stage.totalValue)}</div>
            )}
            {stage.count > 0 && (
              <p className="text-xs text-muted-foreground/50 mt-2">Click to view</p>
            )}
          </div>
        ))}
      </div>

      {/* Expanded quotes dialog */}
      <Dialog open={!!selectedStage} onOpenChange={() => setSelectedStage(null)}>
        <DialogContent className="max-w-lg max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {selectedStage && <span className={`w-3 h-3 rounded-full ${selectedStage.color}`} />}
              {selectedStage?.label} — {selectedStage?.count} quote{selectedStage?.count !== 1 ? 's' : ''}
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {selectedStage?.quotes.map(q => (
              <button
                key={q.id}
                onClick={() => { navigate(`/quote/${q.id}`); setSelectedStage(null); }}
                className="w-full text-left rounded-lg border bg-card px-4 py-3 hover:shadow-sm hover:border-primary/30 transition-all"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-sm truncate">{q.customer_name}</span>
                  <span className="text-xs text-muted-foreground shrink-0">{formatCurrency(q.total || 0)}</span>
                </div>
                {q.quote_number && (
                  <p className="text-xs text-muted-foreground mt-0.5">{q.quote_number}</p>
                )}
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}