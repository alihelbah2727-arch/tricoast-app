import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { RefreshCw, Mail, ArrowUpRight, ArrowDownLeft, CheckCircle2, XCircle, ExternalLink, ChevronDown, ChevronUp, FileText, Loader2, Inbox } from 'lucide-react';
import { format } from 'date-fns';
import QuickReplyBar from './QuickReplyBar';

const TYPE_LABELS = {
  quote: 'Quote',
  contract: 'Contract',
  general: 'General',
  payment_verification: 'Payment Verification',
  scope: 'Scope of Work',
  onboarding: 'Onboarding',
  purchase_order: 'Purchase Order',
  inbound: 'Inbound Reply',
};
const TYPE_COLORS = {
  quote: 'bg-blue-50 text-blue-700',
  contract: 'bg-purple-50 text-purple-700',
  general: 'bg-slate-50 text-slate-700',
  payment_verification: 'bg-emerald-50 text-emerald-700',
  scope: 'bg-amber-50 text-amber-700',
  onboarding: 'bg-indigo-50 text-indigo-700',
  purchase_order: 'bg-orange-50 text-orange-700',
  inbound: 'bg-teal-50 text-teal-700',
};

const formatDate = (dateStr) => {
  if (!dateStr) return '—';
  const s = String(dateStr);
  const d = new Date(/[zZ]$/.test(s) || /[+-]\d{2}:?\d{2}$/.test(s) ? s : s + 'Z');
  return format(d, 'MMM d, yyyy · h:mm a');
};

export default function QuoteEmailChain({ quoteId, quoteNumber, quoteRecord = null }) {
  const [expandedId, setExpandedId] = useState(null);

  const { data: logs = [], isLoading, refetch, isFetching } = useQuery({
    queryKey: ['quoteEmailChain', quoteId, quoteNumber],
    queryFn: async () => {
      // Primary: match by quote_id. Fallback: also pull records that share the
      // same quote_number (covers inbound replies whose reply-to address lacked
      // the entity ID, so they were logged with quote_number only).
      const byId = await base44.entities.EmailLog.filter({ quote_id: quoteId }, '-created_date', 200);
      // Second read ONLY when the primary returned nothing. It exists to recover
      // inbound replies that were logged with the quote number alone; running it
      // unconditionally fired a second EmailLog read on every quote page for
      // records the primary read had already returned.
      let byNumber = [];
      if (quoteNumber && byId.length === 0) {
        byNumber = await base44.entities.EmailLog.filter({ quote_number: quoteNumber }, '-created_date', 200);
      }
      // Merge + deduplicate by id
      const seen = new Set();
      const merged = [...byId, ...byNumber].filter(l => {
        if (seen.has(l.id)) return false;
        seen.add(l.id);
        return true;
      });
      return merged;
    },
    enabled: !!quoteId,
    staleTime: 30000,
  });

  // Sort oldest → newest so the thread reads like a conversation
  const sorted = [...logs].sort(
    (a, b) => new Date(a.created_date).getTime() - new Date(b.created_date).getTime()
  );

  const outboundCount = logs.filter(l => l.direction !== 'inbound').length;
  const inboundCount = logs.filter(l => l.direction === 'inbound').length;

  return (
    <Card className="p-6">
      <div className="flex items-center justify-between gap-3 mb-1">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-blue-500/10">
            <Mail className="w-4 h-4 text-blue-600" />
          </div>
          <div>
            <h3 className="text-sm font-semibold">Email Communication</h3>
            <p className="text-xs text-muted-foreground">
              Full chain of sent and received emails for this project
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-2 shrink-0">
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {/* Summary chips */}
      <div className="flex items-center gap-2 mt-4 mb-4">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-blue-50 text-blue-700">
          <ArrowUpRight className="w-3.5 h-3.5" /> {outboundCount} sent
        </span>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-teal-50 text-teal-700">
          <ArrowDownLeft className="w-3.5 h-3.5" /> {inboundCount} received
        </span>
      </div>

      {/* Quick reply buttons */}
      <QuickReplyBar quoteId={quoteId} quoteNumber={quoteNumber} quote={quoteRecord} onSent={refetch} />

      {isLoading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="w-6 h-6 text-muted-foreground animate-spin" />
        </div>
      ) : sorted.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-muted-foreground gap-2">
          <Inbox className="w-8 h-8 opacity-30" />
          <p className="text-sm">No email communication yet for this project.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {sorted.map((log) => {
            const isInbound = log.direction === 'inbound';
            const expanded = expandedId === log.id;
            const failed = log.status === 'failed';
            return (
              <div
                key={log.id}
                className={`rounded-lg border transition-colors ${
                  isInbound
                    ? 'border-teal-200 bg-teal-50/40'
                    : failed
                    ? 'border-red-200 bg-red-50/40'
                    : 'border-border bg-card'
                }`}
              >
                <button
                  onClick={() => setExpandedId(expanded ? null : log.id)}
                  className="w-full text-left px-4 py-3 flex items-start gap-3"
                >
                  {/* Direction icon */}
                  <div className={`shrink-0 mt-0.5 p-1.5 rounded-full ${
                    isInbound ? 'bg-teal-100 text-teal-700' : 'bg-blue-100 text-blue-700'
                  }`}>
                    {isInbound ? <ArrowDownLeft className="w-3.5 h-3.5" /> : <ArrowUpRight className="w-3.5 h-3.5" />}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-xs font-medium px-1.5 py-0.5 rounded ${TYPE_COLORS[log.type] || TYPE_COLORS.general}`}>
                        {TYPE_LABELS[log.type] || log.type}
                      </span>
                      {failed && (
                        <span className="flex items-center gap-1 text-xs font-medium text-red-600">
                          <XCircle className="w-3 h-3" /> Failed
                        </span>
                      )}
                      {!failed && !isInbound && (
                        <span className="flex items-center gap-1 text-xs font-medium text-emerald-600">
                          <CheckCircle2 className="w-3 h-3" /> Delivered
                        </span>
                      )}
                      <span className="text-xs text-muted-foreground ml-auto whitespace-nowrap">
                        {formatDate(log.created_date)}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-foreground mt-1.5 truncate">
                      {log.subject || '—'}
                    </p>
                    <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                      {isInbound ? (
                        <span>From: <span className="text-foreground font-medium">{log.reply_from || log.recipients || '—'}</span></span>
                      ) : (
                        <span>To: <span className="text-foreground font-medium">{log.recipients || '—'}</span></span>
                      )}
                      {log.sent_by_email && (
                        <span className="hidden sm:inline">· Sent by: {log.sent_by_email}</span>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 mt-1">
                    {expanded
                      ? <ChevronUp className="w-4 h-4 text-muted-foreground" />
                      : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
                  </div>
                </button>

                {expanded && (
                  <div className="px-4 pb-4 pl-12 space-y-3">
                    {/* Inbound reply body */}
                    {isInbound && (log.body_text || log.body_html) && (
                      <div>
                        <p className="text-xs font-semibold text-muted-foreground mb-1">Reply body:</p>
                        {log.body_text ? (
                          <p className="text-sm text-gray-700 bg-white border border-teal-100 rounded p-3 whitespace-pre-wrap">{log.body_text}</p>
                        ) : (
                          <iframe
                            srcDoc={log.body_html}
                            sandbox=""
                            className="w-full min-h-[120px] bg-white border border-teal-100 rounded"
                            title="Reply content"
                          />
                        )}
                      </div>
                    )}
                    {isInbound && !log.body_text && !log.body_html && (
                      <div>
                        <p className="text-xs font-semibold text-muted-foreground mb-1">Reply body:</p>
                        <p className="text-xs text-muted-foreground italic bg-muted/30 rounded p-3">
                          Reply content could not be retrieved. The Resend receiving API key may lack permission — see Email Logs for details.
                        </p>
                      </div>
                    )}

                    {/* PDF / preview links */}
                    {!isInbound && (log.type === 'quote' || log.type === 'contract') && (
                      <div className="flex flex-wrap items-center gap-2">
                        {log.pdf_url ? (
                          <a
                            href={log.pdf_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs text-blue-600 hover:underline font-medium"
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> Open Sent PDF
                          </a>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs gap-1.5"
                            onClick={async () => {
                              try {
                                if (log.type === 'contract') {
                                  const res = await base44.functions.invoke('getContractPdfUrl', { quote_id: quoteId });
                                  if (res.data?.file_url) {
                                    window.open(res.data.file_url, '_blank');
                                  } else if (res.data?.pdf_base64) {
                                    const binary = atob(res.data.pdf_base64);
                                    const bytes = new Uint8Array(binary.length);
                                    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
                                    const blob = new Blob([bytes], { type: 'application/pdf' });
                                    window.open(URL.createObjectURL(blob), '_blank');
                                  }
                                } else {
                                  const res = await base44.functions.invoke('getQuotePdfUrl', { quote_id: quoteId });
                                  if (res.data?.file_url) window.open(res.data.file_url, '_blank');
                                }
                              } catch (e) {
                                console.error(e);
                              }
                            }}
                          >
                            <FileText className="w-3.5 h-3.5" /> Preview {log.type === 'contract' ? 'Contract' : 'Quote'} PDF
                          </Button>
                        )}
                        <a
                          href={`/quote-preview/${quoteId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs text-blue-600 hover:underline font-medium"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Open Quote
                        </a>
                      </div>
                    )}

                    {/* Details */}
                    {log.details && (
                      <div>
                        <p className="text-xs font-semibold text-muted-foreground mb-1">Details:</p>
                        <p className="text-xs text-gray-600 bg-muted/30 rounded p-2 whitespace-pre-wrap">{log.details}</p>
                      </div>
                    )}

                    {/* Customer / quote info */}
                    {(log.customer_name || log.quote_number) && (
                      <div className="flex gap-4 text-xs text-muted-foreground">
                        {log.customer_name && <span>Customer: <span className="text-foreground font-medium">{log.customer_name}</span></span>}
                        {log.quote_number && <span>Quote #: <span className="text-foreground font-medium">{log.quote_number}</span></span>}
                      </div>
                    )}

                    {/* Error details */}
                    {log.error_details && (
                      <div>
                        <p className="text-xs font-semibold text-red-700 mb-1">Error Details:</p>
                        <pre className="text-xs text-red-600 whitespace-pre-wrap break-all bg-red-100 rounded p-2">{log.error_details}</pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}