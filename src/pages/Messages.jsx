import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AtSign, ArrowLeft, CheckCheck, MessageSquareQuote, MessagesSquare, Mail, RefreshCw, PenSquare } from 'lucide-react';
import { formatDistanceToNow, format } from 'date-fns';
import MessageInlineReply from '@/components/messages/MessageInlineReply';
import NewMessageComposer from '@/components/messages/NewMessageComposer';

const TABS = [
  { key: 'mentions', label: 'Mentions', icon: AtSign, type: 'mention', empty: 'No mentions yet. When someone @mentions you in a comment, it will show up here.', action: 'mentioned you', avatarClass: 'bg-violet-100 text-violet-700' },
  { key: 'comments', label: 'Comments', icon: MessageSquareQuote, type: 'comment', empty: 'No comments yet. New internal discussion comments on jobs you follow will show up here.', action: 'commented on a job', avatarClass: 'bg-teal-100 text-teal-700' },
  { key: 'replies', label: 'Replies', icon: Mail, type: 'customer_reply', empty: 'No customer replies yet. Replies to outbound quote/scope emails will show up here.', action: 'replied to an email', avatarClass: 'bg-amber-100 text-amber-700' },
];

export default function Messages() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('mentions');
  const [markingAll, setMarkingAll] = useState(false);
  const [composing, setComposing] = useState(false);

  const mentionsQuery = useQuery({
    queryKey: ['messages', 'mentions', user?.email],
    queryFn: () => base44.entities.Notification.filter({ user_email: user.email, type: 'mention' }, '-created_date', 200),
    enabled: !!user?.email,
  });
  const commentsQuery = useQuery({
    queryKey: ['messages', 'comments', user?.email],
    queryFn: () => base44.entities.Notification.filter({ user_email: user.email, type: 'comment' }, '-created_date', 200),
    enabled: !!user?.email,
  });
  const repliesQuery = useQuery({
    queryKey: ['messages', 'replies', user?.email],
    queryFn: () => base44.entities.Notification.filter({ user_email: user.email, type: 'customer_reply' }, '-created_date', 200),
    enabled: !!user?.email,
  });
  const queries = { mentions: mentionsQuery, comments: commentsQuery, replies: repliesQuery };

  // Real-time: refresh the relevant tab when a notification event arrives.
  useEffect(() => {
    if (!user?.email) return;
    const unsubscribe = base44.entities.Notification.subscribe((event) => {
      // Any create/update could affect this user's lists — invalidate all tab queries.
      TABS.forEach((t) => {
        queryClient.invalidateQueries({ queryKey: ['messages', t.key, user.email] });
      });
      queryClient.invalidateQueries({ queryKey: ['dashboard-unread-notifications', user.email] });
      queryClient.invalidateQueries({ queryKey: ['messages-unread-count', user.email] });
    });
    return unsubscribe;
  }, [user?.email, queryClient]);

  const currentTab = TABS.find((t) => t.key === tab);
  const currentQuery = queries[tab];
  const list = currentQuery.data || [];
  const isLoading = currentQuery.isLoading;

  const unreadFor = (key) => (queries[key].data || []).filter((m) => !m.read).length;
  const unreadCount = list.filter((m) => !m.read).length;

  const refresh = () => {
    TABS.forEach((t) => {
      queryClient.invalidateQueries({ queryKey: ['messages', t.key, user?.email] });
    });
    queryClient.invalidateQueries({ queryKey: ['dashboard-unread-notifications', user?.email] });
    queryClient.invalidateQueries({ queryKey: ['messages-unread-count', user?.email] });
  };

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
      await base44.entities.Notification.updateMany(
        { user_email: user.email, type: currentTab.type, read: false },
        { $set: { read: true } }
      );
      refresh();
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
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
              {unreadCount > 0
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

      <div className="flex gap-2 flex-wrap">
        {TABS.map((t) => {
          const count = unreadFor(t.key);
          const Icon = t.icon;
          return (
            <Button
              key={t.key}
              variant={tab === t.key ? 'default' : 'outline'}
              size="sm"
              onClick={() => setTab(t.key)}
            >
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

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Loading…</div>
          ) : list.length === 0 ? (
            <div className="p-12 text-center">
              {(() => { const Icon = currentTab.icon; return <Icon className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />; })()}
              <p className="text-sm text-muted-foreground">{currentTab.empty}</p>
            </div>
          ) : (
            <div className="divide-y">
              {list.map((m) => {
                const canReply = tab !== 'replies' && !!m.quote_id;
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
                        <MessageInlineReply
                          quoteId={m.quote_id}
                          parentAuthorEmail={m.mentioned_by_email}
                          onSubmitted={refresh}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <NewMessageComposer open={composing} onOpenChange={setComposing} onSubmitted={refresh} />
    </div>
  );
}