import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Send, CheckCircle2, AlertCircle, Mail, Inbox } from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';

/**
 * Compact history of purchase-order emails already sent for a job, shown inside
 * the PO send flow so purchasing can review prior sends before sending again.
 */
export default function PreviouslySentPOs({ quoteId }) {
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['previously-sent-pos', quoteId],
    queryFn: () => base44.entities.EmailLog.filter({ quote_id: quoteId, type: 'purchase_order' }, '-created_date', 20),
    enabled: !!quoteId,
  });

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
        <div className="w-3.5 h-3.5 border-2 border-muted border-t-primary rounded-full animate-spin" />
        Loading PO history…
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
        <Inbox className="w-3.5 h-3.5" />
        No POs sent to vendors yet for this job.
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-muted/20">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border/70">
        <Send className="w-3.5 h-3.5 text-primary" />
        <p className="text-xs font-semibold text-foreground">
          Previously Sent POs <span className="text-muted-foreground font-normal">({logs.length})</span>
        </p>
      </div>
      <div className="max-h-44 overflow-y-auto divide-y divide-border/50">
        {logs.map(log => {
          const failed = log.status === 'failed';
          return (
            <div key={log.id} className="flex items-start gap-2.5 px-3 py-2">
              <div className={`shrink-0 mt-0.5 ${failed ? 'text-red-500' : 'text-emerald-600'}`}>
                {failed ? <AlertCircle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium truncate">{log.subject || '(No subject)'}</p>
                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-0.5">
                  <Mail className="w-3 h-3 shrink-0" />
                  <span className="truncate">{log.recipients || log.recipient_email || '—'}</span>
                </div>
              </div>
              <div className="text-right shrink-0">
                {log.created_date && (
                  <p className="text-[11px] text-muted-foreground" title={format(new Date(log.created_date), 'MMM d, yyyy h:mm a')}>
                    {formatDistanceToNow(new Date(log.created_date), { addSuffix: true })}
                  </p>
                )}
                {log.sent_by_email && (
                  <p className="text-[10px] text-muted-foreground/70 truncate max-w-[120px]">{log.sent_by_email.split('@')[0]}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}