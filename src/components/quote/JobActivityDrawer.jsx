import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format } from 'date-fns';
import {
  MessageSquare, History, Package, Mail, CheckCircle2, ArrowRight,
  ClipboardList, FileClock, Filter, Send, Inbox, Clock3,
} from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import QuoteComments from '@/components/quote/QuoteComments';
import { quoteActivityAction, isAutosaveAction } from '@/lib/quoteActivityActions';


const TYPE_META = {
  comment:    { label: 'Comments', icon: MessageSquare, tone: 'bg-emerald-100 text-emerald-700' },
  activity:   { label: 'Activity', icon: History, tone: 'bg-blue-100 text-blue-700' },
  material:   { label: 'Materials', icon: Package, tone: 'bg-purple-100 text-purple-700' },
  approval:   { label: 'Approvals', icon: CheckCircle2, tone: 'bg-orange-100 text-orange-700' },
  email:      { label: 'Emails', icon: Mail, tone: 'bg-sky-100 text-sky-700' },
  scheduling: { label: 'Scheduling', icon: Clock3, tone: 'bg-amber-100 text-amber-700' },
};

function normalizeActivity(log) {
  const cfg = quoteActivityAction(log.action);
  const isApproval = log.action?.startsWith('custom_item_');
  return {
    id: log.id,
    type: isApproval ? 'approval' : 'activity',
    timestamp: log.created_date,
    tone: cfg.tone,
    badge: cfg.label,
    title: log.description || cfg.label,
    actor: log.actor_name || log.actor_email,
    autosave: isAutosaveAction(log.action),
    extra: (log.old_value && log.new_value)
      ? { old: log.old_value, new: log.new_value }
      : null,
  };
}

function normalizeComment(c) {
  return {
    id: c.id,
    type: 'comment',
    timestamp: c.created_date,
    tone: TYPE_META.comment.tone,
    badge: c.author_role || 'comment',
    title: c.message,
    actor: c.author_name || c.author_email,
    extra: (c.mentioned_emails?.length)
      ? { mentions: c.mentioned_emails }
      : null,
  };
}

function normalizeMaterial(log) {
  const verb = log.action === 'created' ? 'Added' : log.action === 'deleted' ? 'Removed' : 'Updated';
  return {
    id: log.id,
    type: 'material',
    timestamp: log.created_date,
    tone: TYPE_META.material.tone,
    badge: 'Materials',
    title: log.description || `${verb} ${log.material_name || 'material'}`,
    actor: log.actor_name || log.actor_email,
    extra: null,
  };
}

function normalizeEmail(log) {
  const inbound = log.direction === 'inbound';
  return {
    id: log.id,
    type: 'email',
    timestamp: log.created_date,
    tone: TYPE_META.email.tone,
    badge: inbound ? 'Reply Received' : (log.type || 'Email'),
    title: log.subject || (inbound ? 'Inbound reply' : 'Email sent'),
    actor: inbound ? log.recipients || log.reply_from : log.sent_by_email || 'system',
    extra: { inbound, status: log.status, recipients: log.recipients, details: log.details },
  };
}

function normalizeSchedulingNote(note, idx) {
  return {
    id: `sched-${idx}`,
    type: 'scheduling',
    timestamp: note.timestamp,
    tone: TYPE_META.scheduling.tone,
    badge: 'Scheduling Note',
    title: note.text,
    actor: note.author || 'Scheduling',
    extra: null,
  };
}

function EntryRow({ entry }) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex flex-col items-center shrink-0 mt-1">
        <div className="w-2 h-2 rounded-full bg-muted-foreground/40" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2 mb-0.5">
          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${entry.tone}`}>
            {entry.badge}
          </span>
          {entry.extra?.old && entry.extra?.new && (
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <span className="line-through opacity-60">{entry.extra.old}</span>
              <ArrowRight className="w-3 h-3" />
              <span className="font-medium text-foreground">{entry.extra.new}</span>
            </span>
          )}
          {entry.extra?.mentions?.length > 0 && (
            <span className="text-xs text-primary font-medium">
              mentioned {entry.extra.mentions.length}
            </span>
          )}
          {entry.extra?.status === 'failed' && (
            <span className="text-xs text-destructive font-medium">failed</span>
          )}
          {entry.extra?.recipients && (
            <span className="text-xs text-muted-foreground truncate max-w-[18rem]">
              → {entry.extra.recipients}
            </span>
          )}
        </div>
        <p className={`text-sm ${entry.type === 'comment' ? 'whitespace-pre-wrap bg-muted/60 rounded-lg px-3 py-2' : 'text-foreground'}`}>
          {entry.title}
        </p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {entry.actor}
          {entry.timestamp && <> · {format(new Date(entry.timestamp), 'MMM d, yyyy h:mm a')}</>}
        </p>
      </div>
    </div>
  );
}

function Timeline({ quoteId, quote }) {
  const [filter, setFilter] = useState('all');
  const [showAutosaves, setShowAutosaves] = useState(false);

  const activityQ = useQuery({
    queryKey: ['quoteActivityLog', quoteId, 'job-activity'],
    queryFn: () => base44.entities.QuoteActivityLog.filter({ quote_id: quoteId }, '-created_date', 1000),
    enabled: !!quoteId,
  });
  const commentQ = useQuery({
    queryKey: ['quoteComments', quoteId, 'job-activity'],
    queryFn: () => base44.entities.QuoteComment.filter({ quote_id: quoteId }, '-created_date', 200),
    enabled: !!quoteId,
  });
  const materialQ = useQuery({
    queryKey: ['materialLineItemLog', quoteId, 'job-activity'],
    queryFn: () => base44.entities.MaterialLineItemLog.filter({ quote_id: quoteId }, '-created_date', 200),
    enabled: !!quoteId,
  });
  const emailQ = useQuery({
    queryKey: ['emailLog', quoteId, 'job-activity'],
    queryFn: () => base44.entities.EmailLog.filter({ quote_id: quoteId }, '-created_date', 200),
    enabled: !!quoteId,
  });

  const loading = activityQ.isLoading || commentQ.isLoading || materialQ.isLoading || emailQ.isLoading;
  const schedulingNotes = Array.isArray(quote?.scheduling_notes) ? quote.scheduling_notes.filter(n => n && (n.text || n.timestamp)) : [];

  const entries = useMemo(() => {
    const all = [
      ...(activityQ.data || []).map(normalizeActivity),
      ...(commentQ.data || []).map(normalizeComment),
      ...(materialQ.data || []).map(normalizeMaterial),
      ...(emailQ.data || []).map(normalizeEmail),
      ...schedulingNotes.map(normalizeSchedulingNote),
    ];
    return all.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
  }, [activityQ.data, commentQ.data, materialQ.data, emailQ.data, schedulingNotes.length]);

  const autosaveCount = useMemo(() => entries.filter(e => e.autosave).length, [entries]);
  const visibleEntries = useMemo(() => (showAutosaves ? entries : entries.filter(e => !e.autosave)), [entries, showAutosaves]);

  const typeCounts = useMemo(() => {
    const counts = {};
    for (const e of visibleEntries) counts[e.type] = (counts[e.type] || 0) + 1;
    return counts;
  }, [visibleEntries]);

  const filtered = filter === 'all' ? visibleEntries : visibleEntries.filter(e => e.type === filter);

  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <div className="w-6 h-6 border-2 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-1.5 flex-wrap">
        <div className="flex items-center gap-1 text-xs text-muted-foreground mr-1">
          <Filter className="w-3.5 h-3.5" />
        </div>
        <button
          onClick={() => setFilter('all')}
          className={`text-xs px-2.5 py-1 rounded-full font-medium transition-colors ${
            filter === 'all' ? 'bg-secondary text-secondary-foreground' : 'bg-muted/60 text-muted-foreground hover:bg-muted'
          }`}
        >
          All ({visibleEntries.length})
        </button>
        {Object.entries(TYPE_META).map(([key, meta]) => {
          if (!typeCounts[key]) return null;
          const Icon = meta.icon;
          return (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`text-xs px-2.5 py-1 rounded-full font-medium transition-colors flex items-center gap-1 ${
                filter === key ? 'bg-secondary text-secondary-foreground' : 'bg-muted/60 text-muted-foreground hover:bg-muted'
              }`}
            >
              <Icon className="w-3 h-3" />
              {meta.label} ({typeCounts[key]})
            </button>
          );
        })}
        {autosaveCount > 0 && (
          <button
            type="button"
            onClick={() => setShowAutosaves(v => !v)}
            className="ml-auto text-xs text-muted-foreground underline-offset-2 hover:underline"
            title="The editor records an entry every time it saves the line items automatically. They are hidden so you can see what people did."
            data-testid="toggle-autosaves"
          >
            {showAutosaves ? 'Hide' : 'Show'} {autosaveCount} autosave{autosaveCount === 1 ? '' : 's'}
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-10 text-muted-foreground text-sm">
          <FileClock className="w-8 h-8 mx-auto mb-2 opacity-30" />
          No activity recorded yet
        </div>
      ) : (
        <div className="space-y-4 overflow-y-auto pr-1" style={{ maxHeight: 'calc(100vh - 200px)' }}>
          {filtered.map(entry => <EntryRow key={entry.id} entry={entry} />)}
        </div>
      )}
    </div>
  );
}

export default function JobActivityDrawer({ quoteId, quote, open, onOpenChange }) {
  return (
    <Sheet open={open} onOpenChange={val => !val && onOpenChange(false)}>
      <SheetContent side="right" className="w-[460px] sm:w-[560px] flex flex-col p-0">
        <SheetHeader className="px-6 py-4 border-b flex-shrink-0">
          <SheetTitle className="flex items-center gap-2 text-base">
            <History className="w-4 h-4 text-muted-foreground" />
            Job Activity
            {quote?.quote_number && (
              <span className="text-xs font-normal text-muted-foreground ml-1">— Quote {quote.quote_number}</span>
            )}
          </SheetTitle>
          <SheetDescription className="text-xs">
            Full timeline of comments, status changes, approvals, material edits, and emails for this job.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-hidden px-4 py-4">
          {quoteId ? (
            <Tabs defaultValue="timeline" className="flex flex-col h-full">
              <TabsList className="mb-3 self-start">
                <TabsTrigger value="timeline" className="gap-1">
                  <History className="w-3.5 h-3.5" /> Timeline
                </TabsTrigger>
                <TabsTrigger value="comments" className="gap-1">
                  <MessageSquare className="w-3.5 h-3.5" /> Comments
                </TabsTrigger>
              </TabsList>
              <TabsContent value="timeline" className="flex-1 overflow-hidden mt-0">
                <Timeline quoteId={quoteId} quote={quote} />
              </TabsContent>
              <TabsContent value="comments" className="flex-1 overflow-hidden mt-0">
                <QuoteComments quoteId={quoteId} />
              </TabsContent>
            </Tabs>
          ) : (
            <p className="text-sm text-muted-foreground text-center mt-10">No job selected.</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}