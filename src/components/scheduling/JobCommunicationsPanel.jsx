import React, { useState, useMemo } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { Send, ArrowDownLeft, FileText, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';

const TYPE_LABEL = {
  quote: 'Quote',
  contract: 'Contract',
  scope: 'Scope',
  purchase_order: 'PO',
  onboarding: 'Onboarding',
  payment_verification: 'Payment Verify',
  general: 'General',
  inbound: 'Reply',
};

/**
 * Per-job communications thread: interleaves outbound scope/quote/PO sends with
 * inbound replies captured via Resend Inbound, so scheduling can track who
 * replied to a scope send without leaving the job drawer.
 */
export default function JobCommunicationsPanel({ emailLogs = [] }) {
  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState({});
  const [fetchedBodies, setFetchedBodies] = useState({});
  const [loadingBodyId, setLoadingBodyId] = useState(null);

  const replyCount = useMemo(
    () => emailLogs.filter((l) => l.direction === 'inbound').length,
    [emailLogs],
  );
  const scopeCount = useMemo(
    () => emailLogs.filter((l) => l.type === 'scope' && l.direction !== 'inbound').length,
    [emailLogs],
  );

  const items = useMemo(() => {
    // emailLogs arrive newest-first (sorted '-created_date' on fetch).
    return emailLogs.filter((l) => {
      if (filter === 'replies') return l.direction === 'inbound';
      if (filter === 'sent') return l.direction !== 'inbound';
      return true;
    });
  }, [emailLogs, filter]);

  const handleLoadBody = async (log) => {
    setLoadingBodyId(log.id);
    try {
      const res = await base44.functions.invoke('fetchInboundReplyBody', { emailLogId: log.id });
      const text = res?.data?.body_text || res?.body_text || '';
      setFetchedBodies((s) => ({ ...s, [log.id]: text }));
    } catch {
      /* non-fatal */
    } finally {
      setLoadingBodyId(null);
    }
  };

  if (!emailLogs.length) {
    return (
      <p className="text-xs text-muted-foreground italic">
        No communications yet for this job. Replies to scopes you send will appear here automatically.
      </p>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="flex gap-1 text-xs">
          {[
            ['all', 'All'],
            ['sent', 'Sent'],
            ['replies', 'Replies'],
          ].map(([id, label]) => (
            <button
              key={id}
              onClick={() => setFilter(id)}
              className={`px-2.5 py-1 rounded-full font-medium transition-colors ${
                filter === id
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:bg-muted/70'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted-foreground ml-auto">
          {replyCount} repl{replyCount !== 1 ? 'ies' : 'y'} · {scopeCount} scope send{scopeCount !== 1 ? 's' : ''}
        </span>
      </div>

      <div className="space-y-2 max-h-[440px] overflow-y-auto pr-1">
        {items.map((log) => {
          const isInbound = log.direction === 'inbound';
          const date = log.created_date ? new Date(log.created_date) : null;
          const body = (fetchedBodies[log.id] ?? log.body_text ?? '').trim();
          const isExpanded = !!expanded[log.id];
          const preview = body.slice(0, 240);
          const hasMore = body.length > 240;
          const canRefetch = !body && !!log.resend_email_id;

          if (isInbound) {
            return (
              <div key={log.id} className="flex gap-2.5">
                <div className="w-7 h-7 rounded-full bg-purple-100 flex items-center justify-center shrink-0 mt-0.5">
                  <ArrowDownLeft className="w-3.5 h-3.5 text-purple-600" />
                </div>
                <div className="flex-1 min-w-0 bg-purple-50/60 border border-purple-200 rounded-lg p-2.5">
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <span className="text-xs font-semibold text-purple-800 truncate">
                      Reply from {log.reply_from || log.sent_by_email || 'Unknown'}
                    </span>
                    {date && (
                      <span className="text-[10px] text-muted-foreground shrink-0">
                        {formatDistanceToNow(date, { addSuffix: true })}
                      </span>
                    )}
                  </div>
                  {log.subject && (
                    <p className="text-xs font-medium text-foreground truncate mb-1">
                      {log.subject.replace(/^Re:\s*/i, '')}
                    </p>
                  )}
                  {body ? (
                    <p className="text-xs text-muted-foreground whitespace-pre-wrap break-words">
                      {isExpanded ? body : preview}
                      {hasMore && (
                        <button
                          onClick={() => setExpanded((s) => ({ ...s, [log.id]: !s[log.id] }))}
                          className="text-primary underline underline-offset-2 ml-1"
                        >
                          {isExpanded ? 'less' : 'more'}
                        </button>
                      )}
                    </p>
                  ) : canRefetch ? (
                    <button
                      onClick={() => handleLoadBody(log)}
                      disabled={loadingBodyId === log.id}
                      className="text-xs text-primary underline underline-offset-2 flex items-center gap-1 disabled:opacity-50"
                    >
                      {loadingBodyId === log.id ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" /> Loading…
                        </>
                      ) : (
                        'Load reply content'
                      )}
                    </button>
                  ) : (
                    <p className="text-xs text-muted-foreground italic">No preview available</p>
                  )}
                </div>
              </div>
            );
          }

          const isScope = log.type === 'scope';
          return (
            <div key={log.id} className="flex gap-2.5 flex-row-reverse">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                  isScope ? 'bg-teal-100' : 'bg-blue-100'
                }`}
              >
                {isScope ? (
                  <FileText className="w-3.5 h-3.5 text-teal-600" />
                ) : (
                  <Send className="w-3.5 h-3.5 text-blue-600" />
                )}
              </div>
              <div className="flex-1 min-w-0 bg-muted/40 border rounded-lg p-2.5">
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <span className="text-xs font-semibold text-foreground truncate">
                    To {log.recipients || log.recipient_email || '—'}
                  </span>
                  {date && (
                    <span className="text-[10px] text-muted-foreground shrink-0">
                      {formatDistanceToNow(date, { addSuffix: true })}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0 ${
                      isScope ? 'bg-teal-100 text-teal-700' : 'bg-blue-100 text-blue-700'
                    }`}
                  >
                    {TYPE_LABEL[log.type] || log.type}
                  </span>
                  {log.subject && (
                    <span className="text-xs font-medium text-foreground truncate flex-1">{log.subject}</span>
                  )}
                </div>
                {log.pdf_url && (
                  <a
                    href={log.pdf_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-primary underline underline-offset-2"
                  >
                    View PDF sent
                  </a>
                )}
                {log.status === 'failed' && (
                  <span className="text-xs text-red-500 font-medium block">Failed to send</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}