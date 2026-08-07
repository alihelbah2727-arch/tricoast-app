import React, { useState, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Loader2, Send, Trash2, Users } from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';
import { parseServerTimestamp } from '@/lib/dateUtils';
import { toast } from 'sonner';
import MentionTextarea from '@/components/quote/MentionTextarea';

const ROLE_BADGE = {
  admin: 'bg-red-50 text-red-700 border-red-200',
  sales_manager: 'bg-purple-50 text-purple-700 border-purple-200',
  data_admin: 'bg-slate-100 text-slate-700 border-slate-200',
  scheduling: 'bg-blue-50 text-blue-700 border-blue-200',
  project_manager: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  senior_project_manager: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  po_orderer: 'bg-amber-50 text-amber-700 border-amber-200',
  finance: 'bg-amber-50 text-amber-700 border-amber-200',
  user: 'bg-slate-100 text-slate-600 border-slate-200',
  contractor: 'bg-orange-50 text-orange-700 border-orange-200',
  subcontractor: 'bg-orange-50 text-orange-700 border-orange-200',
  hr: 'bg-pink-50 text-pink-700 border-pink-200',
};

/**
 * Internal-only "Team Notes" thread for a lead. Messages are stored in the
 * LeadTeamNote entity (never on the Lead's customer-facing conversation log),
 * and @-mentions fire notifications to the mentioned team members.
 */
export default function LeadTeamNotes({ lead, currentUser }) {
  const [message, setMessage] = useState('');
  const [mentionedEmails, setMentionedEmails] = useState([]);
  const queryClient = useQueryClient();
  const bottomRef = useRef(null);

  const { data: allUsers = [] } = useQuery({
    queryKey: ['users-for-mention'],
    queryFn: () => base44.entities.User.list('full_name', 200),
  });

  const { data: notes = [], isLoading } = useQuery({
    queryKey: ['leadTeamNotes', lead?.id],
    queryFn: () => base44.entities.LeadTeamNote.filter({ lead_id: lead.id }, 'created_date', 200),
    enabled: !!lead?.id,
    select: (data) => Array.isArray(data)
      ? [...data].sort((a, b) => new Date(a.created_date) - new Date(b.created_date))
      : [],
  });

  // Realtime: refresh the thread when any note for this lead is created or deleted.
  useEffect(() => {
    if (!lead?.id) return;
    const unsubscribe = base44.entities.LeadTeamNote.subscribe((event) => {
      if (event?.data?.lead_id === lead.id) {
        queryClient.invalidateQueries({ queryKey: ['leadTeamNotes', lead.id] });
      }
    });
    return () => { if (typeof unsubscribe === 'function') unsubscribe(); };
  }, [lead?.id, queryClient]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [notes.length]);

  const addMutation = useMutation({
    mutationFn: async (msg) => {
      const note = await base44.entities.LeadTeamNote.create({
        lead_id: lead.id,
        author_email: currentUser?.email || '',
        author_name: currentUser?.full_name || currentUser?.email || 'Team Member',
        author_role: currentUser?.role || 'user',
        message: msg,
        mentioned_emails: mentionedEmails,
      });
      // Notify each @-mentioned team member (skip self)
      const authorName = currentUser?.full_name || currentUser?.email || 'A teammate';
      const preview = msg.length > 120 ? msg.slice(0, 120) + '…' : msg;
      const context = lead?.customer_name ? ` on Lead · ${lead.customer_name}` : ' on a Lead';
      for (const email of mentionedEmails) {
        if (email === currentUser?.email) continue;
        try {
          await base44.entities.Notification.create({
            user_email: email,
            lead_id: lead.id,
            lead_number: lead.lead_number || lead.booking_id || '',
            type: 'team_mention',
            message: `${authorName} mentioned you${context}: "${preview}"`,
            read: false,
          });
        } catch {
          // keep going even if one notification fails
        }
      }
      return note;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leadTeamNotes', lead.id] });
      setMessage('');
      setMentionedEmails([]);
    },
    onError: (e) => toast.error('Could not post note: ' + (e?.message || e)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.LeadTeamNote.delete(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['leadTeamNotes', lead.id] }),
    onError: (e) => toast.error('Could not delete: ' + (e?.message || e)),
  });

  const handleSubmit = (e) => {
    e?.preventDefault?.();
    const trimmed = message.trim();
    if (!trimmed || addMutation.isPending) return;
    addMutation.mutate(trimmed);
  };

  const renderWithMentions = (text) => {
    if (!text) return null;
    const parts = text.split(/(@\S+)/g);
    return parts.map((p, i) =>
      p.startsWith('@')
        ? <span key={i} className="bg-primary/15 text-primary font-medium rounded px-0.5">{p}</span>
        : <span key={i}>{p}</span>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Banner */}
      <div className="flex items-start gap-2 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600">
        <Users className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
        <span>
          This is an <strong>internal team thread</strong>. Notes here are shared with your team only and are
          kept separate from the customer-facing communication logs. Use <span className="font-mono bg-slate-200 px-1 rounded">@</span> to mention a teammate and notify them.
        </span>
      </div>

      {/* Thread */}
      {isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      ) : notes.length === 0 ? (
        <div className="text-center py-10 text-muted-foreground">
          <Users className="w-8 h-8 mx-auto mb-2 opacity-30" />
          <p className="text-sm">No team notes yet. Start the conversation.</p>
        </div>
      ) : (
        <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
          {notes.map((n) => {
            const isMe = n.author_email === currentUser?.email;
            const ts = n.created_date ? parseServerTimestamp(n.created_date) : null;
            return (
              <div key={n.id} className={`flex gap-3 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
                <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${isMe ? 'bg-primary/15 text-primary' : 'bg-slate-200 text-slate-700'}`}>
                  {(n.author_name || '?')[0].toUpperCase()}
                </div>
                <div className={`max-w-[78%] rounded-xl px-3 py-2 ${isMe ? 'bg-primary/10' : 'bg-muted'}`}>
                  <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                    <span className="text-xs font-semibold">{n.author_name || n.author_email}</span>
                    {n.author_role && (
                      <span className={`text-[9px] font-medium px-1.5 py-0.5 rounded-full border ${ROLE_BADGE[n.author_role] || ROLE_BADGE.user}`}>
                        {n.author_role.replace(/_/g, ' ')}
                      </span>
                    )}
                    {ts && (
                      <span className="text-[10px] text-muted-foreground ml-auto" title={format(ts, 'MMM d, yyyy h:mm a')}>
                        {formatDistanceToNow(ts, { addSuffix: true })}
                      </span>
                    )}
                  </div>
                  <p className="text-sm whitespace-pre-wrap break-words">{renderWithMentions(n.message)}</p>
                </div>
                {(isMe || currentUser?.role === 'admin') && (
                  <button
                    onClick={() => {
                      if (window.confirm('Delete this team note?')) deleteMutation.mutate(n.id);
                    }}
                    className="self-center text-muted-foreground/40 hover:text-red-500 transition-colors shrink-0"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>
      )}

      {/* Composer */}
      <form onSubmit={handleSubmit} className="border-t pt-4 space-y-2">
        <MentionTextarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              handleSubmit(e);
            }
          }}
          users={allUsers}
          onMentionsChange={setMentionedEmails}
          placeholder="Share an internal note with your team… use @ to mention someone (⌘/Ctrl+Enter to send)"
          className="min-h-[70px]"
        />
        {mentionedEmails.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
            <span>Notifying:</span>
            {mentionedEmails.map((em) => (
              <span key={em} className="bg-primary/10 text-primary rounded-full px-2 py-0.5 font-medium">
                @{em.split('@')[0]}
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-muted-foreground">⌘/Ctrl + Enter to send</span>
          <Button type="submit" size="sm" disabled={!message.trim() || addMutation.isPending} className="gap-2">
            {addMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Post Note
          </Button>
        </div>
      </form>
    </div>
  );
}