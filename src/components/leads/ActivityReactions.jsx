import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

const REACTION_EMOJIS = ['👍', '👀', '❓'];

function initials(name, email) {
  const base = (name || email || '?').trim();
  return base.charAt(0).toUpperCase();
}

export default function ActivityReactions({ activity, currentUser, onUpdated }) {
  const [busy, setBusy] = useState(false);
  const email = currentUser?.email || '';
  const name = currentUser?.full_name || email || 'You';
  const reactions = Array.isArray(activity?.reactions) ? activity.reactions : [];
  const acks = Array.isArray(activity?.acknowledgements) ? activity.acknowledgements : [];

  const hasReacted = (emoji) => reactions.some(r => r.emoji === emoji && r.actor_email === email);
  const hasAcked = acks.some(a => a.actor_email === email);

  const persist = async (newReactions, newAcks) => {
    setBusy(true);
    try {
      await base44.entities.LeadActivity.update(activity.id, {
        reactions: newReactions,
        acknowledgements: newAcks,
      });
      onUpdated?.();
    } catch (err) {
      toast.error('Could not update: ' + (err?.message || err));
    } finally {
      setBusy(false);
    }
  };

  const toggleReaction = (emoji) => {
    if (busy) return;
    const next = hasReacted(emoji)
      ? reactions.filter(r => !(r.emoji === emoji && r.actor_email === email))
      : [...reactions, { emoji, actor_email: email, actor_name: name, timestamp: new Date().toISOString() }];
    persist(next, acks);
  };

  const toggleAck = () => {
    if (busy) return;
    const next = hasAcked
      ? acks.filter(a => a.actor_email !== email)
      : [...acks, { actor_email: email, actor_name: name, timestamp: new Date().toISOString() }];
    persist(reactions, next);
  };

  const byEmoji = {};
  reactions.forEach(r => {
    if (!byEmoji[r.emoji]) byEmoji[r.emoji] = [];
    byEmoji[r.emoji].push(r);
  });

  return (
    <div className="flex flex-wrap items-center gap-1.5 mt-2">
      {REACTION_EMOJIS.map(emoji => (
        <button
          key={emoji}
          type="button"
          disabled={busy}
          onClick={() => toggleReaction(emoji)}
          title={hasReacted(emoji) ? 'Reacted' : 'React'}
          className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-sm border transition-colors ${hasReacted(emoji) ? 'bg-primary/15 border-primary/40' : 'bg-muted/50 border-transparent hover:bg-muted'}`}
        >
          {emoji}
        </button>
      ))}
      <button
        type="button"
        disabled={busy}
        onClick={toggleAck}
        className={`inline-flex items-center gap-1 h-7 px-2 rounded-full text-[11px] font-medium border transition-colors ${hasAcked ? 'bg-emerald-100 border-emerald-300 text-emerald-700' : 'bg-muted/50 border-transparent text-muted-foreground hover:bg-muted'}`}
      >
        {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
        {hasAcked ? 'Acknowledged' : 'Acknowledge'}
      </button>

      {Object.entries(byEmoji).map(([emoji, list]) => (
        <span key={emoji} className="inline-flex items-center gap-1 h-7 px-1.5 rounded-full bg-muted/60 border border-border text-[11px]">
          <span>{emoji}</span>
          <span className="flex -space-x-1">
            {list.slice(0, 3).map((r, i) => (
              <span key={i} title={r.actor_name || r.actor_email} className="w-4 h-4 rounded-full bg-primary/80 text-white text-[8px] flex items-center justify-center border border-white">
                {initials(r.actor_name, r.actor_email)}
              </span>
            ))}
          </span>
          {list.length > 3 && <span className="text-muted-foreground">+{list.length - 3}</span>}
          <span className="font-medium">{list.length}</span>
        </span>
      ))}

      {acks.length > 0 && (
        <span
          className="inline-flex items-center gap-1 h-7 px-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-700"
          title={`Acknowledged by ${acks.map(a => a.actor_name || a.actor_email).join(', ')}`}
        >
          <Check className="w-3 h-3" />
          <span className="flex -space-x-1">
            {acks.slice(0, 3).map((a, i) => (
              <span key={i} className="w-4 h-4 rounded-full bg-emerald-500 text-white text-[8px] flex items-center justify-center border border-white">
                {initials(a.actor_name, a.actor_email)}
              </span>
            ))}
          </span>
          {acks.length > 3 && <span>+{acks.length - 3}</span>}
        </span>
      )}
    </div>
  );
}