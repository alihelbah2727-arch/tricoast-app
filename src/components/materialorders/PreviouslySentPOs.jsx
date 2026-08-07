import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import {
  Send, CheckCircle2, AlertCircle, Mail, Inbox, ChevronDown, ChevronUp,
  FileText, User, Calendar, ExternalLink
} from 'lucide-react';
import { format } from 'date-fns';

function DetailRow({ icon: Icon, label, children }) {
  if (!children) return null;
  return (
    <div className="flex items-start gap-2 py-1">
      <Icon className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5" />
      <div className="min-w-0 flex-1">
        <p className="text-[11px] text-muted-foreground">{label}</p>
        <p className="text-xs text-foreground break-words whitespace-pre-wrap">{children}</p>
      </div>
    </div>
  );
}

function SentRow({ log }) {
  const [expanded, setExpanded] = useState(false);
  const failed = log.status === 'failed';
  const recipients = log.recipients || log.recipient_email || (log.recipient_email ? [log.recipient_email].join(', ') : '—');

  return (
    <div className="px-3 py-2">
      <div className="flex items-start gap-2.5">
        <div className={`shrink-0 mt-0.5 ${failed ? 'text-red-500' : 'text-emerald-600'}`}>
          {failed ? <AlertCircle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium truncate">{log.subject || '(No subject)'}</p>
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-0.5">
            <Mail className="w-3 h-3 shrink-0" />
            <span className="truncate">{recipients}</span>
          </div>
        </div>
        <div className="text-right shrink-0">
          {log.created_date && (
            <p className="text-[11px] text-muted-foreground" title={format(new Date(log.created_date), 'MMM d, yyyy h:mm a')}>
              {format(new Date(log.created_date), 'MMM d, h:mm a')}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setExpanded(v => !v)}
          className="shrink-0 text-muted-foreground hover:text-foreground p-0.5"
          title={expanded ? 'Hide details' : 'View details'}
        >
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {expanded && (
        <div className="mt-2 ml-6 rounded-md border border-border/60 bg-background p-2.5 space-y-0.5">
          {log.quote_number && (
            <DetailRow icon={FileText} label="Quote Number">{log.quote_number}</DetailRow>
          )}
          {log.customer_name && (
            <DetailRow icon={User} label="Customer">{log.customer_name}</DetailRow>
          )}
          <DetailRow icon={Mail} label="Recipients">{recipients}</DetailRow>
          {log.sent_by_email && (
            <DetailRow icon={User} label="Sent By">{log.sent_by_email}</DetailRow>
          )}
          {log.created_date && (
            <DetailRow icon={Calendar} label="Sent At">
              {format(new Date(log.created_date), 'MMM d, yyyy h:mm a')}
            </DetailRow>
          )}
          <DetailRow icon={CheckCircle2} label="Status">
            <span className={failed ? 'text-red-500' : 'text-emerald-600'}>
              {failed ? 'Failed' : 'Success'}
            </span>
          </DetailRow>
          {log.details && (
            <DetailRow icon={FileText} label="Details">{log.details}</DetailRow>
          )}
          {log.error_details && (
            <DetailRow icon={AlertCircle} label="Error">{log.error_details}</DetailRow>
          )}
          {log.pdf_url && (
            <a
              href={log.pdf_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              View sent PO PDF
            </a>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * History of purchase-order emails already sent for a job, shown inside the
 * PO send flow so purchasing can review prior sends before sending again.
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
      <div className="max-h-56 overflow-y-auto divide-y divide-border/50">
        {logs.map(log => (
          <SentRow key={log.id} log={log} />
        ))}
      </div>
    </div>
  );
}