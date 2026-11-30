import React, { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Loader2, PhoneCall, Mail, MessageSquareText, CalendarClock, MessageSquare, ArrowRight,
  Calendar, CornerUpLeft, ChevronDown, ChevronRight, Search, X, ShoppingCart,
} from 'lucide-react';
import { format, formatDistanceToNow, isToday, isYesterday } from 'date-fns';
import { parseServerTimestamp } from '@/lib/dateUtils';
import ActivityReactions from '@/components/leads/ActivityReactions';
import ActivityReplyComposer from '@/components/leads/ActivityReplyComposer';
import ActivityLogComposer from '@/components/leads/ActivityLogComposer';
import { formatPersonName } from '@/lib/displayName';

const ACTIVITY_ICONS = {
  phone_call: <PhoneCall className="w-4 h-4 text-blue-500" />,
  text: <MessageSquareText className="w-4 h-4 text-teal-500" />,
  follow_up: <CalendarClock className="w-4 h-4 text-amber-500" />,
  email: <Mail className="w-4 h-4 text-purple-500" />,
  status_change: <ArrowRight className="w-4 h-4 text-emerald-500" />,
  note: <MessageSquare className="w-4 h-4 text-muted-foreground" />,
  material_shopping: <ShoppingCart className="w-4 h-4 text-indigo-500" />,
};

const ACTIVITY_LABELS = {
  phone_call: 'Phone Call',
  text: 'Text Message',
  follow_up: 'Follow-up Scheduled',
  email: 'Email Sent',
  status_change: 'Status Changed',
  note: 'Note',
  material_shopping: 'Shopping for Materials with Customer',
};

const TYPE_OPTIONS = [
  { value: 'phone_call', label: 'Call' },
  { value: 'text', label: 'Text' },
  { value: 'follow_up', label: 'Follow-up' },
  { value: 'email', label: 'Email' },
  { value: 'status_change', label: 'Status' },
  { value: 'note', label: 'Note' },
  { value: 'material_shopping', label: 'Materials' },
];

function dayKey(d) { return format(d, 'yyyy-MM-dd'); }
function dayLabel(d) {
  if (isToday(d)) return 'Today';
  if (isYesterday(d)) return 'Yesterday';
  return format(d, 'MMM d, yyyy');
}

export default function LeadActivityLog({ activities, loadingActivities, currentUser, lead, allLeads, onActivityUpdated }) {
  const [typeFilter, setTypeFilter] = useState(new Set());
  const [actorFilter, setActorFilter] = useState('__all__');
  const [keyword, setKeyword] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [collapsed, setCollapsed] = useState(new Set());
  const [replyToActivityId, setReplyToActivityId] = useState(null);

  const actors = useMemo(() => {
    const map = new Map();
    (activities || []).forEach(a => {
      if (!a.actor_email || map.has(a.actor_email)) return;
      map.set(a.actor_email, formatPersonName(a.actor_name) || a.actor_email);
    });
    return Array.from(map.entries()).map(([email, name]) => ({ email, name }));
  }, [activities]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const from = dateFrom ? new Date(dateFrom + 'T00:00:00') : null;
    const to = dateTo ? new Date(dateTo + 'T23:59:59') : null;
    return (activities || []).filter(a => {
      if (typeFilter.size && !typeFilter.has(a.type)) return false;
      if (actorFilter !== '__all__' && a.actor_email !== actorFilter) return false;
      if (kw) {
        const hay = `${a.title || ''} ${a.notes || ''}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      if (a.created_date) {
        const d = parseServerTimestamp(a.created_date);
        if (from && d < from) return false;
        if (to && d > to) return false;
      }
      return true;
    });
  }, [activities, typeFilter, actorFilter, keyword, dateFrom, dateTo]);

  const groups = useMemo(() => {
    const map = new Map();
    filtered.forEach(a => {
      const d = a.created_date ? parseServerTimestamp(a.created_date) : new Date();
      const k = dayKey(d);
      if (!map.has(k)) map.set(k, { key: k, date: d, items: [] });
      map.get(k).items.push(a);
    });
    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }, [filtered]);

  const hasFilters = typeFilter.size > 0 || actorFilter !== '__all__' || keyword || dateFrom || dateTo;

  const clearFilters = () => {
    setTypeFilter(new Set());
    setActorFilter('__all__');
    setKeyword('');
    setDateFrom('');
    setDateTo('');
  };

  const toggleType = (t) => {
    setTypeFilter(prev => {
      const n = new Set(prev);
      if (n.has(t)) n.delete(t); else n.add(t);
      return n;
    });
  };

  const toggleCollapse = (key) => {
    setCollapsed(prev => {
      const n = new Set(prev);
      if (n.has(key)) n.delete(key); else n.add(key);
      return n;
    });
  };

  return (
    <div className="space-y-3">
      {/* Inline composer to log a new activity */}
      <ActivityLogComposer
        lead={lead}
        currentUser={currentUser}
        onLogged={onActivityUpdated}
        defaultOpen={false}
      />

      {loadingActivities ? (
        <div className="flex justify-center py-8">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      ) : (!activities || activities.length === 0) ? (
        <div className="text-center py-10 text-muted-foreground">
          <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-30" />
          <p className="text-sm">No activity yet — log your first interaction above.</p>
        </div>
      ) : (
      <React.Fragment>
      {/* Filter bar */}
      <div className="rounded-lg border bg-muted/20 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {TYPE_OPTIONS.map(t => (
            <button
              key={t.value}
              type="button"
              onClick={() => toggleType(t.value)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${typeFilter.has(t.value) ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-muted-foreground border-border hover:bg-muted'}`}
            >
              <span className="flex items-center">{ACTIVITY_ICONS[t.value]}</span> {t.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <div className="relative">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input value={keyword} onChange={e => setKeyword(e.target.value)} placeholder="Search notes..." className="h-8 pl-7 text-xs" />
          </div>
          <Select value={actorFilter} onValueChange={setActorFilter}>
            <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="All actors" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All actors</SelectItem>
              {actors.map(a => <SelectItem key={a.email} value={a.email}>{a.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="h-8 text-xs" />
          <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="h-8 text-xs" />
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{filtered.length} of {activities.length} activities</span>
          {hasFilters && (
            <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 text-primary hover:underline">
              <X className="w-3 h-3" /> Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Grouped collapsible timeline */}
      {filtered.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground text-sm">No activities match your filters.</div>
      ) : (
        <div className="space-y-4">
          {groups.map(group => {
            const isCollapsed = collapsed.has(group.key);
            return (
              <div key={group.key}>
                <button
                  type="button"
                  onClick={() => toggleCollapse(group.key)}
                  className="w-full flex items-center gap-2 px-3 py-1.5 rounded-md bg-muted border border-border mb-2 hover:bg-muted/70"
                >
                  {isCollapsed ? <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />}
                  <span className="text-xs font-semibold">{dayLabel(group.date)}</span>
                  <span className="ml-auto text-[10px] bg-card border border-border rounded-full px-1.5 py-0.5 text-muted-foreground">{group.items.length}</span>
                </button>
                {!isCollapsed && (
                  <div className="relative">
                    <div className="absolute left-4 top-0 bottom-0 w-px bg-border" />
                    <div className="space-y-4">
                      {group.items.map(a => (
                        <div key={a.id} className="flex gap-4 pl-2">
                          <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0 relative z-10 border-2 border-background">
                            {ACTIVITY_ICONS[a.type] || <MessageSquare className="w-4 h-4" />}
                          </div>
                          <div className="flex-1 bg-muted/30 rounded-lg px-4 py-3 min-w-0 border border-border/50">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-medium">{a.title || ACTIVITY_LABELS[a.type]}</p>
                              <span className="text-xs text-muted-foreground shrink-0 text-right">
                                {a.created_date ? formatDistanceToNow(parseServerTimestamp(a.created_date), { addSuffix: true }) : ''}
                                {a.created_date && <span className="block text-[10px]">{format(parseServerTimestamp(a.created_date), 'MMM d, yyyy h:mm a')}</span>}
                              </span>
                            </div>
                            {a.notes && <p className="text-xs text-muted-foreground mt-1">{a.notes}</p>}
                            {a.follow_up_date && (
                              <p className="text-xs text-amber-600 mt-1 flex items-center gap-1">
                                <Calendar className="w-3 h-3" /> Follow-up: {format(new Date(a.follow_up_date), 'MMM d, yyyy')}
                              </p>
                            )}
                            {(a.old_status || a.new_status) && (
                              <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                                <ArrowRight className="w-3 h-3" /> {a.old_status || '—'} → {a.new_status || '—'}
                              </p>
                            )}
                            <p className="text-xs text-muted-foreground/60 mt-1">
                              by <span className="font-medium text-muted-foreground">{formatPersonName(a.actor_name) || a.actor_email || 'System'}</span>
                              {a.actor_name && a.actor_email ? ` (${a.actor_email})` : ''}
                            </p>
                            <ActivityReactions activity={a} currentUser={currentUser} onUpdated={onActivityUpdated} />
                            <div className="flex items-center gap-1 mt-1.5">
                              <button
                                type="button"
                                onClick={() => setReplyToActivityId(prev => (prev === a.id ? null : a.id))}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                              >
                                <CornerUpLeft className="w-3 h-3" /> Reply
                              </button>
                            </div>
                            {replyToActivityId === a.id && (
                              <ActivityReplyComposer
                                activity={a}
                                lead={lead}
                                currentUser={currentUser}
                                onReplied={onActivityUpdated}
                                onClose={() => setReplyToActivityId(null)}
                              />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      </React.Fragment>
      )}
    </div>
  );
}