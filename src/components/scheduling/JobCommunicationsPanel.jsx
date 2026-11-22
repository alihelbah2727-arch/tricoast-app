import React, { useState, useMemo, useEffect } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { Send, ArrowDownLeft, FileText, Loader2, Reply, RotateCcw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';
import { base44 } from '@/api/base44Client';
import useUndoableSend from '@/lib/useUndoableSend';
import UndoSendBar from '@/components/email/UndoSendBar';
import { clearEmailDraft, readEmailDraft, saveEmailDraft } from '@/lib/emailDraft';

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
export default function JobCommunicationsPanel({ emailLogs = [], quote = null }) {
  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState({});
  const [fetchedBodies, setFetchedBodies] = useState({});
  const [loadingBodyId, setLoadingBodyId] = useState(null);

  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();

  const [composing, setComposing] = useState(false);
  const [replyTo, setReplyTo] = useState('');
  const [replySubject, setReplySubject] = useState('');
  const [replyBody, setReplyBody] = useState('');
  const [sending, setSending] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  // Owns job-reply sends here (it can restore the reply as a draft). Contract,
  // purchase-order and scope sends are handled by the app-wide bar instead.
  const undo = useUndoableSend({ excludeKinds: ['contract', 'purchase_order', 'scope'] });

  const REPLY_ROLES = new Set([
    'admin', 'sales_manager', 'scheduling', 'project_manager',
    'po_orderer', 'purchasing', 'finance', 'contract_admin', 'data_admin',
  ]);
  const canReply = !!quote && !!user && (!user.role || REPLY_ROLES.has(user.role));

  // Prefill the composer from the most recent inbound reply (or the quote's
  // customer email) the first time it is opened.
  const latestInbound = useMemo(
    () => emailLogs.find((l) => l.direction === 'inbound'),
    [emailLogs],
  );
  useEffect(() => {
    if (!composing) return;
    if (!replyTo) {
      setReplyTo(latestInbound?.reply_from || latestInbound?.sent_by_email || quote?.customer_email || '');
    }
    if (!replySubject) {
      const base = latestInbound?.subject
        ? latestInbound.subject.replace(/^Re:\s*/i, '')
        : `${quote?.quote_number || ''} — ${quote?.customer_name || ''}`.trim();
      setReplySubject(base ? `Re: ${base}` : '');
    }
  }, [composing]); // eslint-disable-line react-hooks/exhaustive-deps

  // A message that was undone (or left unsent when the page closed) comes back as
  // an editable draft rather than disappearing.
  useEffect(() => {
    if (!quote?.id) return;
    const draft = readEmailDraft(quote.id);
    if (!draft?.body) return;
    setReplyTo(draft.to || '');
    setReplySubject(draft.subject || '');
    setReplyBody(draft.body || '');
    setDraftRestored(true);
    setComposing(true);
  }, [quote?.id]);

  // The draft has served its purpose once the queued email is genuinely on its way.
  useEffect(() => {
    if (!quote?.id) return;
    if (undo.phase === 'submitted' || undo.phase === 'delivered' || undo.phase === 'failed') {
      clearEmailDraft(quote.id);
      setDraftRestored(false);
    }
  }, [undo.phase, quote?.id]);

  const invalidateComms = () => {
    queryClient.invalidateQueries({
      predicate: (q) =>
        Array.isArray(q.queryKey) &&
        q.queryKey.some(
          (k) =>
            typeof k === 'string' &&
            (k.includes('email-log') || k === 'jobEmailLogs' || k === 'drawer-email-logs' || k === 'scope-panel-email-logs'),
        ),
    });
  };

  const handleSendReply = async () => {
    if (!quote?.id) return;
    if (!replyTo.trim() || !replySubject.trim() || !replyBody.trim()) {
      toast({ title: 'Please fill in the recipient, subject and message', variant: 'destructive' });
      return;
    }
    setSending(true);
    try {
      // Queued rather than sent: the email waits out its undo window on the server,
      // so it still goes out if this tab is closed — and can be recalled until then.
      const data = await undo.queue({
        kind: 'job_reply',
        quote_id: quote.id,
        quote_number: quote.quote_number,
        customer_name: quote.customer_name,
        to: replyTo.trim(),
        subject: replySubject.trim(),
        body: replyBody.trim(),
      });
      saveEmailDraft(quote.id, { to: replyTo.trim(), subject: replySubject.trim(), body: replyBody.trim() });
      setDraftRestored(false);
      setComposing(false);
      invalidateComms();
      toast({ title: `Reply queued — ${data?.delay_seconds ?? 45}s to undo` });
    } catch (e) {
      toast({ title: 'Failed to queue the reply', description: e?.response?.data?.error || e.message, variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  const handleUndo = async () => {
    const result = await undo.cancel();
    if (result?.cancelled) {
      const draft = result.draft || {};
      setReplyTo(draft.to || replyTo);
      setReplySubject(draft.subject || replySubject);
      setReplyBody(draft.body || replyBody);
      setComposing(true);
      setDraftRestored(true);
      toast({ title: 'Email cancelled', description: 'Nobody received it — your message is back as an editable draft.' });
    } else {
      toast({
        title: 'Could not cancel',
        description: result?.message || 'This email has already been submitted and cannot be recalled.',
        variant: 'destructive',
      });
    }
    invalidateComms();
  };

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

  const composer = canReply && (
    <div className="mt-3 border-t pt-3">
      {!composing ? (
        <button
          onClick={() => setComposing(true)}
          className="w-full flex items-center justify-center gap-2 text-xs font-medium px-3 py-2 rounded-lg border border-dashed border-primary/40 text-primary hover:bg-primary/5 transition-colors"
        >
          <Reply className="w-3.5 h-3.5" /> Reply to customer
        </button>
      ) : (
        <div className="space-y-2 rounded-lg border bg-card p-3">
          {draftRestored && (
            <p className="text-[11px] text-amber-700 flex items-center gap-1">
              <RotateCcw className="w-3 h-3" /> Cancelled — nothing was sent. This draft is yours to edit.
            </p>
          )}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground shrink-0">To</span>
            <input
              value={replyTo}
              onChange={(e) => setReplyTo(e.target.value)}
              placeholder="customer email"
              className="flex-1 h-8 text-xs rounded-md border border-input bg-transparent px-2 focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>
          <input
            value={replySubject}
            onChange={(e) => setReplySubject(e.target.value)}
            placeholder="Subject"
            className="w-full h-8 text-xs rounded-md border border-input bg-transparent px-2 focus-visible:ring-1 focus-visible:ring-ring"
          />
          <textarea
            value={replyBody}
            onChange={(e) => setReplyBody(e.target.value)}
            placeholder="Type your reply…"
            rows={4}
            className="w-full text-xs rounded-md border border-input bg-transparent px-2 py-1.5 resize-y focus-visible:ring-1 focus-visible:ring-ring"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => { setComposing(false); setReplyBody(''); }}
              disabled={sending}
              className="text-xs px-2.5 py-1.5 rounded-md text-muted-foreground hover:bg-muted"
            >
              Cancel
            </button>
            <button
              onClick={handleSendReply}
              disabled={sending}
              className="text-xs font-medium px-3 py-1.5 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 flex items-center gap-1.5"
            >
              {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              {sending ? 'Sending…' : 'Send reply'}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  if (!emailLogs.length) {
    return (
      <div>
        <p className="text-xs text-muted-foreground italic mb-2">
          No communications yet for this job. Replies to scopes you send will appear here automatically.
        </p>
        {composer}
        <UndoSendBar
          phase={undo.phase}
          secondsLeft={undo.secondsLeft}
          recipient={undo.pending?.to_emails || ''}
          busy={undo.busy}
          onUndo={handleUndo}
          onDismiss={undo.dismiss}
        />
      </div>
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

      {composer}

      <UndoSendBar
        phase={undo.phase}
        secondsLeft={undo.secondsLeft}
        recipient={undo.pending?.to_emails || ''}
        busy={undo.busy}
        onUndo={handleUndo}
        onDismiss={undo.dismiss}
      />
    </div>
  );
}