import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format } from 'date-fns';
import { History, ArrowRight } from 'lucide-react';
import { formatPersonName } from '@/lib/displayName';
import { quoteActivityAction, isAutosaveAction } from '@/lib/quoteActivityActions';


export default function QuoteActivityLog({ quoteId }) {
  const [showAutosaves, setShowAutosaves] = useState(false);
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['quoteActivityLog', quoteId],
    queryFn: () => base44.entities.QuoteActivityLog.filter({ quote_id: quoteId }, '-created_date', 1000),
    enabled: !!quoteId,
  });

  if (isLoading) {
    return (
      <div className="flex justify-center py-6">
        <div className="w-6 h-6 border-2 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  const autosaveCount = logs.filter(l => isAutosaveAction(l.action)).length;
  const shown = showAutosaves ? logs : logs.filter(l => !isAutosaveAction(l.action));

  if (logs.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground text-sm">
        <History className="w-8 h-8 mx-auto mb-2 opacity-30" />
        No activity recorded yet
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {autosaveCount > 0 && (
        <button
          type="button"
          onClick={() => setShowAutosaves(v => !v)}
          className="text-xs text-muted-foreground underline-offset-2 hover:underline"
          title="The editor records an entry every time it saves the line items automatically."
        >
          {showAutosaves ? 'Hide' : 'Show'} {autosaveCount} autosave{autosaveCount === 1 ? '' : 's'}
        </button>
      )}
      {shown.length === 0 && (
        <p className="text-sm text-muted-foreground">Only autosaves so far.</p>
      )}
      {shown.map((log) => {
        const config = quoteActivityAction(log.action);
        return (
          <div key={log.id} className="flex items-start gap-3">
            {/* Timeline dot */}
            <div className="flex flex-col items-center shrink-0 mt-1">
              <div className="w-2 h-2 rounded-full bg-muted-foreground/40" />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-0.5">
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${config.tone}`}>
                  {config.label}
                </span>
                {log.old_value && log.new_value && (
                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                    <span className="line-through opacity-60">{log.old_value}</span>
                    <ArrowRight className="w-3 h-3" />
                    <span className="font-medium text-foreground">{log.new_value}</span>
                  </span>
                )}
              </div>
              <p className="text-sm text-foreground">{log.description}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {formatPersonName(log.actor_name) || log.actor_email}
                {log.created_date && (
                  <> · {format(new Date(log.created_date), 'MMM d, yyyy h:mm a')}</>
                )}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}