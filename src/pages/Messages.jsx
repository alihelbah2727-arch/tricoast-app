import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AtSign, ArrowLeft, CheckCheck, MessageSquareQuote, MessagesSquare } from 'lucide-react';
import { format } from 'date-fns';

export default function Messages() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('mentions');
  const [markingAll, setMarkingAll] = useState(false);

  const { data: mentions = [], isLoading: mentionsLoading } = useQuery({
    queryKey: ['messages-mentions', user?.email],
    queryFn: () => base44.entities.Notification.filter(
      { user_email: user.email, type: 'mention' },
      '-created_date',
      200
    ),
    enabled: !!user?.email,
  });

  const { data: comments = [], isLoading: commentsLoading } = useQuery({
    queryKey: ['messages-comments', user?.email],
    queryFn: () => base44.entities.Notification.filter(
      { user_email: user.email, type: 'comment' },
      '-created_date',
      200
    ),
    enabled: !!user?.email,
  });

  const list = tab === 'mentions' ? mentions : comments;
  const isLoading = tab === 'mentions' ? mentionsLoading : commentsLoading;
  const unreadCount = list.filter(m => !m.read).length;
  const mentionsUnread = mentions.filter(m => !m.read).length;
  const commentsUnread = comments.filter(m => !m.read).length;

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['messages-mentions', user?.email] });
    queryClient.invalidateQueries({ queryKey: ['messages-comments', user?.email] });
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
      const unread = list.filter(m => !m.read);
      if (unread.length === 0) return;
      await base44.entities.Notification.updateMany(
        { user_email: user.email, type: tab, read: false },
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
                ? `${unreadCount} unread in ${tab === 'mentions' ? 'mentions' : 'comments'}`
                : "You're all caught up"}
            </p>
          </div>
        </div>
        {unreadCount > 0 && (
          <Button variant="outline" size="sm" onClick={markAllRead} disabled={markingAll}>
            <CheckCheck className="w-4 h-4 mr-1" /> Mark all read
          </Button>
        )}
      </div>

      <div className="flex gap-2">
        <Button
          variant={tab === 'mentions' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setTab('mentions')}
        >
          <AtSign className="w-4 h-4 mr-1.5" /> Mentions
          {mentionsUnread > 0 && (
            <span className="ml-1.5 inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-primary-foreground/20 text-[10px] font-bold">
              {mentionsUnread}
            </span>
          )}
        </Button>
        <Button
          variant={tab === 'comments' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setTab('comments')}
        >
          <MessageSquareQuote className="w-4 h-4 mr-1.5" /> Comments
          {commentsUnread > 0 && (
            <span className="ml-1.5 inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-primary-foreground/20 text-[10px] font-bold">
              {commentsUnread}
            </span>
          )}
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Loading…</div>
          ) : list.length === 0 ? (
            <div className="p-12 text-center">
              {tab === 'mentions' ? (
                <AtSign className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
              ) : (
                <MessageSquareQuote className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
              )}
              <p className="text-sm text-muted-foreground">
                {tab === 'mentions'
                  ? 'No mentions yet. When someone @mentions you in a comment, it will show up here.'
                  : 'No comments yet. New internal discussion comments on jobs you follow will show up here.'}
              </p>
            </div>
          ) : (
            <div className="divide-y">
              {list.map(m => (
                <button
                  key={m.id}
                  onClick={() => handleOpen(m)}
                  className={`w-full text-left p-4 hover:bg-muted/50 transition-colors flex gap-3 ${!m.read ? 'bg-primary/5' : ''}`}
                >
                  <div className="shrink-0 mt-0.5">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-semibold ${tab === 'mentions' ? 'bg-violet-100 text-violet-700' : 'bg-teal-100 text-teal-700'}`}>
                      {(m.mentioned_by_name || m.mentioned_by_email || '?').charAt(0).toUpperCase()}
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold">{m.mentioned_by_name || m.mentioned_by_email || 'Someone'}</span>
                      <span className="text-xs text-muted-foreground">
                        {tab === 'mentions' ? 'mentioned you' : 'commented on a job'}
                      </span>
                      {m.quote_number && (
                        <span className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground">Quote {m.quote_number}</span>
                      )}
                      {m.line_item_name && (
                        <span className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground truncate max-w-[12rem]">{m.line_item_name}</span>
                      )}
                      {!m.read && <span className="w-2 h-2 rounded-full bg-primary" />}
                    </div>
                    <p className="text-sm text-foreground/80 mt-1 line-clamp-3 whitespace-pre-wrap">{m.message}</p>
                    <p className="text-xs text-muted-foreground mt-1.5">
                      {m.created_date ? format(new Date(m.created_date), 'MMM d, yyyy • h:mm a') : ''}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}