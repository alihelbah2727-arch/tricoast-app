import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { subDays } from 'date-fns';
import { Send, XCircle, RefreshCw, Mail, Search, FileText, ExternalLink, ChevronDown, ChevronUp, Eye, Loader2, Calendar, ArrowDownLeft, MessageSquare, Clock, Undo2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useAuth } from '@/lib/AuthContext';
import QuoteEngagementDashboard from '@/pages/QuoteEngagementDashboard';
import { useAllUsers } from '@/lib/useAllUsers';
import EmailStatusBadge from '@/components/email/EmailStatusBadge';
import UndoWindowSetting from '@/components/email/UndoWindowSetting';
import { useToast } from '@/components/ui/use-toast';

const TYPE_LABELS = { quote: 'Quote', contract: 'Contract', general: 'General', payment_verification: 'Payment Verification', scope: 'Scope of Work', onboarding: 'Onboarding', purchase_order: 'Purchase Order', inbound: 'Inbound Reply', sms: 'SMS' };
const TYPE_COLORS = {
  quote: 'bg-blue-50 text-blue-700',
  contract: 'bg-purple-50 text-purple-700',
  general: 'bg-slate-50 text-slate-700',
  payment_verification: 'bg-emerald-50 text-emerald-700',
  scope: 'bg-amber-50 text-amber-700',
  onboarding: 'bg-indigo-50 text-indigo-700',
  purchase_order: 'bg-orange-50 text-orange-700',
  inbound: 'bg-teal-50 text-teal-700',
  sms: 'bg-pink-50 text-pink-700',
};

function EmailLogTab() {
  const [expandedId, setExpandedId] = useState(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateRange, setDateRange] = useState('all');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 50;
  const [previewLog, setPreviewLog] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const { user } = useAuth();

  const [previewError, setPreviewError] = useState(null);
  const [replyLog, setReplyLog] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const [consultantFilter, setConsultantFilter] = useState('all');
  const { toast } = useToast();
  const isConsultantRole = user?.role === 'user';
  const { data: allUsers = [] } = useAllUsers(undefined, { enabled: !isConsultantRole });
  const consultants = React.useMemo(
    () => (allUsers || [])
      .filter(u => u.role === 'user')
      .map(u => ({ email: u.email, name: u.full_name || u.email }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    [allUsers]
  );

  const resolveQuoteId = async (log) => {
    if (log.quote_id) return log.quote_id;
    // Parse quote number from stored field or end of subject (e.g. "— TC-20260618-0040")
    const qNum = log.quote_number || (() => {
      const match = (log.subject || '').match(/[—–]\s*([A-Z0-9-]{6,24})\s*$/);
      return match ? match[1].trim() : null;
    })();
    if (qNum) {
      const results = await base44.entities.Quote.filter({ quote_number: qNum });
      if (results[0]?.id) return results[0].id;
    }
    return null;
  };

  const openPreview = async (log, e) => {
    e.stopPropagation();
    setPreviewLog(log);
    setPreviewUrl(null);
    setPreviewError(null);
    setPreviewLoading(true);
    try {
      // If we stored the PDF URL at send time, use it directly — open in new tab (exact snapshot sent to customer)
      if (log.pdf_url) {
        window.open(log.pdf_url, '_blank');
        setPreviewLoading(false);
        setPreviewLog(null);
        return;
      }

      // Otherwise regenerate from current data
      const quoteId = await resolveQuoteId(log);
      if (!quoteId) {
        setPreviewError('Quote not found — this log entry has no linked quote.');
        setPreviewLoading(false);
        return;
      }
      if (log.type === 'contract') {
        const res = await base44.functions.invoke('getContractPdfUrl', { quote_id: quoteId });
        const { pdf_base64, file_url } = res.data || {};
        if (file_url) {
          setPreviewUrl(file_url);
        } else if (pdf_base64) {
          const binary = atob(pdf_base64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
          const blob = new Blob([bytes], { type: 'application/pdf' });
          setPreviewUrl(URL.createObjectURL(blob));
        } else {
          setPreviewError('Contract PDF could not be generated.');
        }
      } else {
        const res = await base44.functions.invoke('getQuotePdfUrl', { quote_id: quoteId });
        if (res.data?.file_url) {
          setPreviewUrl(res.data.file_url);
        } else {
          setPreviewError('Quote PDF could not be generated.');
        }
      }
    } catch (err) {
      setPreviewError(err?.response?.data?.error || err?.message || 'Failed to generate preview.');
    } finally {
      setPreviewLoading(false);
    }
  };

  // Cancel a queued email from the log. The server answers with the real outcome —
  // a cancellation is only ever reported when the send was genuinely prevented.
  const handleCancelQueued = async (log) => {
    setCancellingId(log.id);
    try {
      const res = await base44.functions.invoke('cancelQueuedEmail', {
        id: log.scheduled_email_id,
        reason: 'Cancelled from Email Delivery Log',
      });
      const data = res?.data || {};
      if (data.cancelled) {
        toast({ title: 'Email cancelled', description: 'It was never submitted, so nobody received it.' });
      } else {
        toast({
          title: 'Could not cancel',
          description: data.message || 'This email has already been submitted and cannot be recalled.',
          variant: 'destructive',
        });
      }
      refetch();
    } catch (e) {
      toast({ title: 'Could not cancel', description: e?.response?.data?.error || e.message, variant: 'destructive' });
    } finally {
      setCancellingId(null);
    }
  };

  const { data: emailLogsRaw = [], isLoading, refetch } = useQuery({
    queryKey: ['emailLogs', user?.email, user?.role, dateRange],
    queryFn: () => {
      const query = {};
      if (user?.role !== 'admin' && user?.role !== 'data_admin') {
        query.$or = [
          { sent_by_email: user?.email },
          { recipient_email: user?.email },
        ];
      }
      if (dateRange !== 'all') {
        const since = subDays(new Date(), parseInt(dateRange)).toISOString();
        query.created_date = { $gte: since };
      }
      return base44.entities.EmailLog.filter(query, '-created_date', 200);
    },
    enabled: !!user?.email,
    staleTime: 30000,
  });

  // SMS delivery logs live in QuoteActivityLog (sms_sent / sms_failed actions).
  // Filter by action at the DB level — without it, ~200 newer non-SMS activities
  // would push SMS records out of the top-200 window returned by the query.
  const { data: smsActivity = [], isLoading: smsLoading } = useQuery({
    queryKey: ['smsActivityLogs', user?.email, user?.role, dateRange],
    queryFn: () => {
      const actionFilter = { $or: [{ action: 'sms_sent' }, { action: 'sms_failed' }] };
      const clauses = [actionFilter];
      if (user?.role !== 'admin' && user?.role !== 'data_admin') clauses.push({ actor_email: user?.email });
      if (dateRange !== 'all') {
        const since = subDays(new Date(), parseInt(dateRange)).toISOString();
        clauses.push({ created_date: { $gte: since } });
      }
      const query = clauses.length === 1 ? clauses[0] : { $and: clauses };
      return base44.entities.QuoteActivityLog.filter(query, '-created_date', 200);
    },
    enabled: !!user?.email,
    staleTime: 30000,
  });

  const smsLogs = React.useMemo(() =>
    (smsActivity || [])
      .map((l) => ({
        id: `sms_${l.id}`,
        _isSms: true,
        type: 'sms',
        direction: 'outbound',
        quote_id: l.quote_id || null,
        quote_number: l.quote_number || null,
        subject: l.description || 'SMS message',
        recipients: l.description || '—',
        sent_by_email: l.actor_email || '—',
        status: l.action === 'sms_sent' ? 'success' : 'failed',
        error_details: l.action === 'sms_failed' ? l.new_value : null,
        details: l.description,
        created_date: l.created_date,
      })),
    [smsActivity]
  );

  const logs = React.useMemo(
    () => [...(emailLogsRaw || []), ...smsLogs].sort(
      (a, b) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime()
    ),
    [emailLogsRaw, smsLogs]
  );

  const failed = logs.filter(l => l.status === 'failed').length;
  const pending = logs.filter(l => l.status === 'pending' || l.status === 'sending').length;
  const success = logs.filter(l => ['success', 'sent', 'delivered'].includes(l.status)).length;

  const filteredLogs = logs.filter(l => {
    if (consultantFilter !== 'all' && l.sent_by_email !== consultantFilter) return false;
    if (typeFilter !== 'all' && l.type !== typeFilter) return false;
    if (statusFilter !== 'all' && l.status !== statusFilter) return false;
    if (search) {
      const s = search.toLowerCase();
      return (l.subject || '').toLowerCase().includes(s)
        || (l.recipients || '').toLowerCase().includes(s)
        || (l.sent_by_email || '').toLowerCase().includes(s)
        || (l.customer_name || '').toLowerCase().includes(s);
    }
    return true;
  });

  const paginatedLogs = filteredLogs.slice(0, page * PAGE_SIZE);
  const hasMore = filteredLogs.length > paginatedLogs.length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Email Delivery Log</h1>
          <p className="text-sm text-muted-foreground mt-1">Track the status of every quote and contract email sent</p>
        </div>
        <div className="flex items-center gap-4">
          <UndoWindowSetting />
          <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-2">
            <RefreshCw className="w-4 h-4" /> Refresh
          </Button>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="p-4 flex items-center gap-3">
          <Mail className="w-5 h-5 text-muted-foreground" />
          <div>
            <p className="text-xs text-muted-foreground">Total Sent</p>
            <p className="text-2xl font-bold">{logs.length}</p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <Clock className="w-5 h-5 text-amber-500" />
          <div>
            <p className="text-xs text-muted-foreground">Pending (undo open)</p>
            <p className="text-2xl font-bold text-amber-600">{pending}</p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <Send className="w-5 h-5 text-sky-500" />
          <div>
            <p className="text-xs text-muted-foreground">Sent</p>
            <p className="text-2xl font-bold text-sky-600">{success}</p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <XCircle className="w-5 h-5 text-red-500" />
          <div>
            <p className="text-xs text-muted-foreground">Failed</p>
            <p className="text-2xl font-bold text-red-600">{failed}</p>
          </div>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search subject, recipient, sender..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
            className="pl-8"
          />
        </div>
        <Select value={dateRange} onValueChange={v => { setDateRange(v); setPage(1); }}>
          <SelectTrigger className="w-36">
            <Calendar className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" />
            <SelectValue placeholder="Date Range" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7">Last 7 days</SelectItem>
            <SelectItem value="30">Last 30 days</SelectItem>
            <SelectItem value="90">Last 90 days</SelectItem>
            <SelectItem value="all">All time</SelectItem>
          </SelectContent>
        </Select>
        <Select value={typeFilter} onValueChange={v => { setTypeFilter(v); setPage(1); }}>
          <SelectTrigger className="w-36">
            <SelectValue placeholder="Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="quote">Quote</SelectItem>
            <SelectItem value="contract">Contract</SelectItem>
            <SelectItem value="general">General</SelectItem>
            <SelectItem value="payment_verification">Payment Verification</SelectItem>
            <SelectItem value="scope">Scope of Work</SelectItem>
            <SelectItem value="onboarding">Onboarding</SelectItem>
            <SelectItem value="purchase_order">Purchase Order</SelectItem>
            <SelectItem value="inbound">Inbound Reply</SelectItem>
            <SelectItem value="sms">SMS (Text)</SelectItem>
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={v => { setStatusFilter(v); setPage(1); }}>
          <SelectTrigger className="w-36">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="sent">Sent</SelectItem>
            <SelectItem value="delivered">Delivered</SelectItem>
            <SelectItem value="success">Sent (legacy)</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
            <SelectItem value="failed">Failed</SelectItem>
          </SelectContent>
        </Select>
        {!isConsultantRole && (
          <Select value={consultantFilter} onValueChange={v => { setConsultantFilter(v); setPage(1); }}>
            <SelectTrigger className="w-48">
              <SelectValue placeholder="Consultant" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Consultants</SelectItem>
              {consultants.map(c => (
                <SelectItem key={c.email} value={c.email}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* Table */}
      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="flex justify-center py-12">
            <div className="w-7 h-7 border-4 border-muted border-t-primary rounded-full animate-spin" />
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground text-sm">No emails match your filters.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-xs text-muted-foreground uppercase tracking-wide">
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-left px-4 py-3">Type</th>
                <th className="text-left px-4 py-3">Subject</th>
                <th className="text-left px-4 py-3">Recipients</th>
                <th className="text-left px-4 py-3">Sent By</th>
                <th className="text-left px-4 py-3">Sent</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {paginatedLogs.map(log => (
                <React.Fragment key={log.id}>
                  <tr
                    className={`hover:bg-muted/20 cursor-pointer ${log.status === 'failed' ? 'bg-red-50/50' : log.status === 'pending' ? 'bg-amber-50/40' : ''}`}
                    onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                  >
                    <td className="px-4 py-3">
                      <EmailStatusBadge status={log.status} direction={log.direction} />
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${TYPE_COLORS[log.type] || TYPE_COLORS.general}`}>
                        {TYPE_LABELS[log.type] || log.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-[260px] truncate text-gray-700">{log.subject || '—'}</td>
                    <td className="px-4 py-3 text-gray-600 max-w-[180px] truncate text-xs">
                      {log.direction === 'inbound' ? `↓ ${log.reply_from || log.recipients || '—'}` : (log.recipients || '—')}
                    </td>
                    <td className="px-4 py-3 text-gray-500 text-xs max-w-[160px] truncate">{log.sent_by_email || '—'}</td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      <div className="flex items-start gap-2">
                        <div className="flex flex-col leading-tight">
                          {log.created_date ? (() => {
                            const s = String(log.created_date);
                            const d = new Date(/[zZ]$/.test(s) || /[+-]\d{2}:?\d{2}$/.test(s) ? s : s + 'Z');
                            return (
                              <>
                                <span className="text-sm font-bold text-foreground tabular-nums">{d.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', hour12: true })}</span>
                                <span className="text-muted-foreground">{d.toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
                              </>
                            );
                          })() : '—'}
                        </div>
                        {expandedId === log.id ? <ChevronUp className="w-3 h-3 text-muted-foreground mt-1" /> : <ChevronDown className="w-3 h-3 text-muted-foreground mt-1" />}
                      </div>
                    </td>
                  </tr>
                  {expandedId === log.id && (
                    <tr className={log.status === 'failed' ? 'bg-red-50' : 'bg-muted/10'}>
                      <td colSpan={6} className="px-4 py-3 space-y-3">
                        {/* Undo Send — offered only while the email is genuinely still waiting */}
                        {log.status === 'pending' && log.scheduled_email_id && (
                          <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
                            <Clock className="w-3.5 h-3.5 text-amber-700" />
                            <span className="text-xs text-amber-800 flex-1">
                              Waiting to send{log.undo_expires_at ? ` — the undo window closes at ${new Date(log.undo_expires_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true })}` : ''}. Nothing has reached the recipient yet.
                            </span>
                            {(log.sent_by_email === user?.email || user?.role === 'admin') ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs gap-1.5"
                                disabled={cancellingId === log.id}
                                onClick={e => { e.stopPropagation(); handleCancelQueued(log); }}
                              >
                                {cancellingId === log.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Undo2 className="w-3 h-3" />}
                                Undo send
                              </Button>
                            ) : (
                              <span className="text-[11px] text-amber-700">Only the sender or an admin can cancel this</span>
                            )}
                          </div>
                        )}
                        {(log.status === 'sent' || log.status === 'delivered' || log.status === 'success') && log.direction !== 'inbound' && (
                          <p className="text-xs text-muted-foreground">
                            Submitted to the mail provider — an accepted email cannot be recalled, and delivery is confirmed only when the provider reports it.
                          </p>
                        )}
                        {/* Document preview links */}
                        {!log._isSms && (log.type === 'quote' || log.type === 'contract' || log.quote_id || log.quote_number) && (
                         <div className="flex flex-wrap items-center gap-2">
                           {(log.type === 'quote' || log.type === 'contract') && (
                             <Button
                               size="sm"
                               variant="outline"
                               className="h-7 text-xs gap-1.5"
                               onClick={e => openPreview(log, e)}
                             >
                               {log.pdf_url
                                 ? <><ExternalLink className="w-3 h-3" /> Open Sent PDF</>
                                 : <><Eye className="w-3 h-3" /> Preview {log.type === 'contract' ? 'Contract' : 'Quote'} PDF</>
                               }
                             </Button>
                           )}
                           {log.quote_id && (
                             <a
                               href={`/quote-preview/${log.quote_id}`}
                               target="_blank"
                               rel="noopener noreferrer"
                               className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline font-medium"
                               onClick={e => e.stopPropagation()}
                             >
                               <ExternalLink className="w-3 h-3" /> Open Quote
                             </a>
                           )}
                           {log.quote_id && (log.type === 'quote' || log.type === 'contract') && (
                             <a
                               href={`/public-quote/${log.quote_id}`}
                               target="_blank"
                               rel="noopener noreferrer"
                               className="inline-flex items-center gap-1 text-xs text-orange-600 hover:underline font-medium"
                               onClick={e => e.stopPropagation()}
                             >
                               <ExternalLink className="w-3 h-3" /> Customer View
                             </a>
                           )}
                         </div>
                        )}
                        {/* Details / notes */}
                        {log.details && (
                          <div>
                            <p className="text-xs font-semibold text-muted-foreground mb-1">Details:</p>
                            <p className="text-xs text-gray-600 bg-muted/30 rounded p-2 whitespace-pre-wrap">{log.details}</p>
                          </div>
                        )}
                        {log.direction === 'inbound' && (log.body_text || log.body_html) && (
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <p className="text-xs font-semibold text-muted-foreground">Reply body:</p>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-6 text-xs gap-1"
                                onClick={e => { e.stopPropagation(); setReplyLog(log); }}
                              >
                                <Eye className="w-3 h-3" /> View Full Reply
                              </Button>
                            </div>
                            {log.body_text ? (
                              <p className="text-xs text-gray-700 bg-teal-50 border border-teal-100 rounded p-2 whitespace-pre-wrap line-clamp-6">{log.body_text}</p>
                            ) : (
                              <p className="text-xs text-gray-500 italic">HTML reply — click "View Full Reply" to render.</p>
                            )}
                          </div>
                        )}
                        {/* Customer & quote info */}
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
                        {/* SMS delivery indicator (text message logs) */}
                        {log._isSms && (
                          <div className="flex items-center gap-2 text-xs text-pink-700">
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>Text message {log.status === 'success' ? 'sent' : 'failed to send'}</span>
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {/* Load More */}
      {hasMore && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>Showing {paginatedLogs.length} of {filteredLogs.length} emails</span>
          <button onClick={() => setPage(p => p + 1)} className="text-primary hover:underline font-medium">
            Load {Math.min(PAGE_SIZE, filteredLogs.length - paginatedLogs.length)} more
          </button>
        </div>
      )}

      {/* PDF Preview Modal */}
      <Dialog open={!!previewLog} onOpenChange={() => { setPreviewLog(null); setPreviewUrl(null); setPreviewError(null); }}>
        <DialogContent className="max-w-4xl w-full h-[85vh] flex flex-col p-0">
          <DialogHeader className="px-4 py-3 border-b shrink-0 flex-row items-center justify-between">
            <DialogTitle className="text-sm font-semibold">
              {previewLog?.type === 'contract' ? 'Contract' : 'Quote'} Preview
              {previewLog?.quote_number && <span className="ml-2 text-muted-foreground font-mono text-xs">#{previewLog.quote_number}</span>}
              {previewLog?.customer_name && <span className="ml-2 text-muted-foreground text-xs">— {previewLog.customer_name}</span>}
              {previewLog?.pdf_url
                ? <span className="ml-2 text-xs text-emerald-600 font-normal">(exact version sent)</span>
                : <span className="ml-2 text-xs text-amber-600 font-normal">(regenerated from current data)</span>
              }
            </DialogTitle>
            {previewUrl && (
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-primary hover:underline mr-6"
                onClick={e => e.stopPropagation()}
              >
                <ExternalLink className="w-3 h-3" /> Open in new tab
              </a>
            )}
          </DialogHeader>
          <div className="flex-1 overflow-hidden">
            {previewLoading ? (
              <div className="flex items-center justify-center h-full gap-2 text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin" /> Generating preview…
              </div>
            ) : previewUrl ? (
              <iframe
                src={previewUrl}
                className="w-full h-full border-0"
                title="Document Preview"
              />
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-3">
                <FileText className="w-10 h-10 opacity-30" />
                <p className="text-sm">{previewError || 'Could not generate preview for this document.'}</p>
                {previewLog?.quote_id && (
                  <a href={`/quote-preview/${previewLog.quote_id}`} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline">
                    Open Quote Preview instead
                  </a>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Inbound Reply Body Viewer */}
      <Dialog open={!!replyLog} onOpenChange={() => setReplyLog(null)}>
        <DialogContent className="max-w-3xl w-full h-[80vh] flex flex-col p-0">
          <DialogHeader className="px-4 py-3 border-b shrink-0">
            <DialogTitle className="text-sm font-semibold flex items-center gap-2">
              <ArrowDownLeft className="w-4 h-4 text-teal-600" />
              Reply from {replyLog?.reply_from || replyLog?.recipients || '—'}
              {replyLog?.quote_number && <span className="ml-1 text-muted-foreground font-mono text-xs">#{replyLog.quote_number}</span>}
            </DialogTitle>
            {replyLog?.subject && <p className="text-xs text-muted-foreground mt-1 font-normal">{replyLog.subject}</p>}
          </DialogHeader>
          <div className="flex-1 overflow-auto p-4">
            {replyLog?.body_html ? (
              <iframe
                srcDoc={replyLog.body_html}
                className="w-full h-full min-h-[55vh] border-0 bg-white rounded"
                sandbox=""
                title="Reply body"
              />
            ) : replyLog?.body_text ? (
              <pre className="text-sm text-gray-700 whitespace-pre-wrap font-sans bg-teal-50 border border-teal-100 rounded p-4">{replyLog.body_text}</pre>
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-2">
                <FileText className="w-8 h-8 opacity-30" />
                <p className="text-sm">No body content was stored for this reply.</p>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function EmailLogs() {
  return (
    <Tabs defaultValue="logs" className="space-y-6">
      <TabsList>
        <TabsTrigger value="logs" className="gap-2"><Mail className="w-4 h-4" /> Email Delivery Log</TabsTrigger>
        <TabsTrigger value="engagement" className="gap-2"><Eye className="w-4 h-4" /> Quote Engagement</TabsTrigger>
      </TabsList>
      <TabsContent value="logs" className="space-y-6 focus-visible:outline-none">
        <EmailLogTab />
      </TabsContent>
      <TabsContent value="engagement" className="focus-visible:outline-none">
        <QuoteEngagementDashboard />
      </TabsContent>
    </Tabs>
  );
}