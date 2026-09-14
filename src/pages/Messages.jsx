import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AtSign, ArrowLeft, CheckCheck, MessageSquareQuote, MessagesSquare, Mail,
  RefreshCw, PenSquare, Search, Filter, Users, User as UserIcon, ChevronDown,
} from 'lucide-react';
import { formatDistanceToNow, format } from 'date-fns';
import MessageInlineReply from '@/components/messages/MessageInlineReply';
import NewMessageComposer from '@/components/messages/NewMessageComposer';

const TABS = [
  { key: 'mentions', label: 'Mentions', icon: AtSign, type: 'mention', empty: 'No mentions yet. When someone @mentions a user in a comment, it will show up here.', action: 'mentioned', avatarClass: 'bg-violet-100 text-violet-700' },
  { key: 'comments', label: 'Comments', icon: MessageSquareQuote, type: 'comment', empty: 'No comments yet. New internal discussion comments on jobs will show up here.', action: 'commented on a job', avatarClass: 'bg-teal-100 text-teal-700' },
  { key: 'replies', label: 'Replies', icon: Mail, type: 'customer_reply', empty: 'No customer replies yet. Replies to outbound quote/scope emails will show up here.', action: 'replied to an email', avatarClass: 'bg-amber-100 text-amber-700' },
];

const ROLE_BADGE = {
  admin: 'bg-red-100 text-red-700',
  sales_manager: 'bg-blue-100 text-blue-700',
  sales: 'bg-emerald-100 text-emerald-700',
  scheduling: 'bg-teal-100 text-teal-700',
  finance: 'bg-amber-100 text-amber-700',
  contract_admin: 'bg-purple-100 text-purple-700',
  po_orderer: 'bg-orange-100 text-orange-700',
  project_manager: 'bg-indigo-100 text-indigo-700',
  data_admin: 'bg-slate-200 text-slate-700',
  hr: 'bg-pink-100 text-pink-700',
  subcontractor: 'bg-cyan-100 text-cyan-700',
};
const roleBadge = (r) => ROLE_BADGE[r] || 'bg-muted text-muted-foreground';

const ORG_ROLES = ['admin', 'sales_manager', 'data_admin'];
const PAGE_SIZE = 25;

export default function Messages() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canViewOrg = ORG_ROLES.includes(user?.role);
  const [mode, setMode] = useState(canViewOrg ? 'org' : 'mine');
  const [tab, setTab] = useState('mentions');
  const [markingAll, setMarkingAll] = useState(false);
  const [composing, setComposing] = useState(false);

  // Org-view filters
  const [roleFilter, setRoleFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [readFilter, setReadFilter] = useState('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // --- Personal mode queries (current user only) ---
  const mentionsQuery = useQuery({
    queryKey: ['messages', 'mentions', user?.email],
    queryFn: () => base44.entities.Notification.filter({ user_email: user.email, type: 'mention' }, '-created_date', 200),
    enabled: !!user?.email && mode === 'mine',
  });
  const commentsQuery = useQuery({
    queryKey: ['messages', 'comments', user?.email],
    queryFn: () => base44.entities.Notification.filter({ user_email: user.email, type: 'comment' }, '-created_date', 200),
    enabled: !!user?.email && mode === 'mine',
  });
  const repliesQuery = useQuery({
    queryKey: ['messages', 'replies', user?.email],
    queryFn: () => base44.entities.Notification.filter({ user_email: user.email, type: 'customer_reply' }, '-created_date', 200),
    enabled: !!user?.email && mode === 'mine',
  });
  const personalQueries = { mentions: mentionsQuery, comments: commentsQuery, replies: repliesQuery };

  // --- Org mode: all notifications + all users (for role mapping) ---
  const orgQuery = useQuery({
    queryKey: ['messages', 'org', 'all'],
    queryFn: () => base44.entities.Notification.list('-created_date', 500),
    enabled: mode === 'org',
  });
  const usersQuery = useQuery({
    queryKey: ['messages', 'org-users'],
    queryFn: () => base44.entities.User.list('-created_date', 500),
    enabled: mode === 'org',
  });

  // email -> { role, name } map for org view
  const userMap = useMemo(() => {
    const map = {};
    (usersQuery.data || []).forEach((u) => {
      if (u.email) map[u.email.toLowerCase()] = { role: u.role, name: u.full_name || u.email };
    });
    return map;
  }, [usersQuery.data]);

  // Roles present among notification recipients (for the filter dropdown)
  const availableRoles = useMemo(() => {
    const set = new Set();
    (orgQuery.data || []).forEach((n) => {
      const r = userMap[n.user_email?.toLowerCase()]?.role;
      if (r) set.add(r);
    });
    return Array.from(set).sort();
  }, [orgQuery.data, userMap]);

  // Real-time refresh
  useEffect(() => {
    const unsubscribe = base44.entities.Notification.subscribe(() => {
      if (mode === 'mine') {
        TABS.forEach((t) => queryClient.invalidateQueries({ queryKey: ['messages', t.key, user?.email] }));
      } else {
        queryClient.invalidateQueries({ queryKey: ['messages', 'org', 'all'] });
      }
      queryClient.invalidateQueries({ queryKey: ['dashboard-unread-notifications', user?.email] });
      queryClient.invalidateQueries({ queryKey: ['messages-unread-count', user?.email] });
    });
    return unsubscribe;
  }, [user?.email, queryClient, mode]);

  const currentTab = TABS.find((t) => t.key === tab);

  const refresh = () => {
    if (mode === 'mine') {
      TABS.forEach((t) => queryClient.invalidateQueries({ queryKey: ['messages', t.key, user?.email] }));
    } else {
      queryClient.invalidateQueries({ queryKey: ['messages', 'org', 'all'] });
    }
    queryClient.invalidateQueries({ queryKey: ['dashboard-unread-notifications', user?.email] });
    queryClient.invalidateQueries({ queryKey: ['messages-unread-count', user?.email] });
  };

  // --- Derive the displayed list per mode ---
  const personalList = (personalQueries[tab]?.data) || [];
  const orgAll = orgQuery.data || [];

  const orgFilteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orgAll
      .filter((n) => n.type === currentTab.type)
      .filter((n) => {
        if (roleFilter === 'all') return true;
        const r = userMap[n.user_email?.toLowerCase()]?.role;
        return r === roleFilter;
      })
      .filter((n) => {
        if (readFilter === 'all') return true;
        return readFilter === 'unread' ? !n.read : !!n.read;
      })
      .filter((n) => {
        if (!q) return true;
        const recipient = userMap[n.user_email?.toLowerCase()]?.name || n.user_email || '';
        const hay = [n.message, n.quote_number, n.line_item_name, recipient, n.mentioned_by_name, n.mentioned_by_email, n.reply_from]
          .filter(Boolean).join(' ').toLowerCase();
        return hay.includes(q);
      });
  }, [orgAll, currentTab.type, roleFilter, readFilter, searchQuery, userMap]);

  const list = mode === 'org' ? orgFilteredList : personalList;
  const visibleList = mode === 'org' ? list.slice(0, visibleCount) : list;

  const isLoading = mode === 'mine' ? personalQueries[tab]?.isLoading : orgQuery.isLoading;

  const unreadFor = (key) => {
    if (mode === 'mine') return (personalQueries[key]?.data || []).filter((m) => !m.read).length;
    return orgAll.filter((n) => n.type === TABS.find((t) => t.key === key).type && !n.read).length;
  };
  const unreadCount = list.filter((m) => !m.read).length;

  // Reset filters when switching mode/tab
  useEffect(() => { setVisibleCount(PAGE_SIZE); }, [mode, tab, roleFilter, readFilter, searchQuery]);

  const handleOpen = async (m) => {
    if (!m.read) {
      try { await base44.entities.Notification.update(m.id, { read: true }); } catch {}
      refresh();
    }
    if (m.quote_id) navigate(`/quote/${m.quote_id}`);
  };

  const markAllRead = async () => {
    setMarkingAll(true);
    try {
      const unread = list.filter((m) => !m.read);
      if (unread.length === 0) return;
      if (mode === 'mine') {
        await base44.entities.Notification.updateMany(
          { user_email: user.email, type: currentTab.type, read: false },
          { $set: { read: true } }
        );
      } else {
        // Org mode: mark all unread of this type (and current role filter) as read
        await base44.entities.Notification.updateMany(
          { type: currentTab.type, read: false, ...(roleFilter !== 'all' ? { user_email: { $in: (usersQuery.data || []).filter((u) => u.role === roleFilter).map((u) => u.email) } } : {}) },
          { $set: { read: true } }
        );
      }
      refresh();
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <MessagesSquare className="w-5 h-5 text-primary" /> Messages
            </h1>
            <p className="text-sm text-muted-foreground">
              {mode === 'org'
                ? `Organization-wide • ${list.length} shown • ${unreadCount} unread`
                : unreadCount > 0
                  ? `${unreadCount} unread in ${currentTab.label.toLowerCase()}`
                  : "You're all caught up"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" onClick={refresh} title="Refresh">
            <RefreshCw className="w-4 h-4" />
          </Button>
          <Button size="sm" onClick={() => setComposing(true)} className="gap-1.5">
            <PenSquare className="w-4 h-4" /> New message
          </Button>
          {unreadCount > 0 && (
            <Button variant="outline" size="sm" onClick={markAllRead} disabled={markingAll}>
              <CheckCheck className="w-4 h-4 mr-1" /> Mark all read
            </Button>
          )}
        </div>
      </div>

      {/* Mode toggle (admin only) */}
      {canViewOrg && (
        <div className="flex items-center gap-1 rounded-lg border bg-muted/30 p-1 w-fit">
          <Button size="sm" variant={mode === 'org' ? 'default' : 'ghost'} className="gap-1.5" onClick={() => setMode('org')}>
            <Users className="w-4 h-4" /> Organization
          </Button>
          <Button size="sm" variant={mode === 'mine' ? 'default' : 'ghost'} className="gap-1.5" onClick={() => setMode('mine')}>
            <UserIcon className="w-4 h-4" /> Mine
          </Button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 flex-wrap">
        {TABS.map((t) => {
          const count = unreadFor(t.key);
          const Icon = t.icon;
          return (
            <Button key={t.key} variant={tab === t.key ? 'default' : 'outline'} size="sm" onClick={() => setTab(t.key)}>
              <Icon className="w-4 h-4 mr-1.5" /> {t.label}
              {count > 0 && (
                <span className="ml-1.5 inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-primary-foreground/20 text-[10px] font-bold">
                  {count}
                </span>
              )}
            </Button>
          );
        })}
      </div>

      {/* Org-view filters */}
      {mode === 'org' && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search message, quote, recipient, sender…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <Filter className="w-4 h-4 text-muted-foreground" />
            <select
              className="h-9 text-sm border border-input rounded-md px-2 bg-transparent focus:outline-none focus:ring-1 focus:ring-ring"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="all">All roles</option>
              {availableRoles.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <select
              className="h-9 text-sm border border-input rounded-md px-2 bg-transparent focus:outline-none focus:ring-1 focus:ring-ring"
              value={readFilter}
              onChange={(e) => setReadFilter(e.target.value)}
            >
              <option value="all">All</option>
              <option value="unread">Unread</option>
              <option value="read">Read</option>
            </select>
          </div>
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Loading…</div>
          ) : visibleList.length === 0 ? (
            <div className="p-12 text-center">
              {(() => { const Icon = currentTab.icon; return <Icon className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />; })()}
              <p className="text-sm text-muted-foreground">{currentTab.empty}</p>
            </div>
          ) : (
            <div className="divide-y">
              {visibleList.map((m) => {
                const canReply = tab !== 'replies' && !!m.quote_id;
                const recipient = mode === 'org' ? userMap[m.user_email?.toLowerCase()] : null;
                const recipientName = mode === 'org' ? (recipient?.name || m.user_email || '—') : null;
                const recipientRole = mode === 'org' ? recipient?.role : null;
                return (
                  <div
                    key={m.id}
                    onClick={() => handleOpen(m)}
                    className={`w-full text-left p-4 hover:bg-muted/50 transition-colors flex gap-3 cursor-pointer ${!m.read ? 'bg-primary/5' : ''}`}
                  >
                    <div className="shrink-0 mt-0.5">
                      <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-semibold ${currentTab.avatarClass}`}>
                        {(m.mentioned_by_name || m.mentioned_by_email || m.reply_from || '?').charAt(0).toUpperCase()}
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold">{m.mentioned_by_name || m.mentioned_by_email || m.reply_from || 'Someone'}</span>
                        <span className="text-xs text-muted-foreground">{currentTab.action}</span>
                        {mode === 'org' && recipientName && (
                          <span className="text-xs text-muted-foreground">
                            → <span className="font-medium text-foreground">{recipientName}</span>
                            {recipientRole && <span className={`ml-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${roleBadge(recipientRole)}`}>{recipientRole}</span>}
                          </span>
                        )}
                        {m.quote_number && (
                          <span className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground">Quote {m.quote_number}</span>
                        )}
                        {m.line_item_name && (
                          <span className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground truncate max-w-[12rem]">{m.line_item_name}</span>
                        )}
                        {!m.read && <span className="w-2 h-2 rounded-full bg-primary" />}
                      </div>
                      <p className="text-sm text-foreground/80 mt-1 line-clamp-3 whitespace-pre-wrap">{m.message}</p>
                      <p className="text-xs text-muted-foreground mt-1.5" title={m.created_date ? format(new Date(m.created_date), 'MMM d, yyyy • h:mm a') : ''}>
                        {m.created_date ? `${formatDistanceToNow(new Date(m.created_date), { addSuffix: true })} • ${format(new Date(m.created_date), 'MMM d, h:mm a')}` : ''}
                      </p>
                      {canReply && (
                        <MessageInlineReply quoteId={m.quote_id} parentAuthorEmail={m.mentioned_by_email} onSubmitted={refresh} />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Load more (org mode only) */}
      {mode === 'org' && visibleList.length < list.length && (
        <div className="flex justify-center">
          <Button variant="outline" size="sm" onClick={() => setVisibleCount((c) => c + PAGE_SIZE)} className="gap-1.5">
            <ChevronDown className="w-4 h-4" /> Load more ({list.length - visibleList.length} remaining)
          </Button>
        </div>
      )}

      <NewMessageComposer open={composing} onOpenChange={setComposing} onSubmitted={refresh} />
    </div>
  );
}