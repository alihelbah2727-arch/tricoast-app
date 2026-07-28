import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { MessageSquare, Send, Loader2, ChevronDown, ChevronUp } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';

export default function JobNotesThread({ quote, onNoteAdded }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  const notes = (quote.scheduling_notes || []).slice().sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

  const handleSend = async () => {
    if (!text.trim()) return;
    setSaving(true);
    const newNote = {
      text: text.trim(),
      author: user?.full_name || user?.email || 'Contractor',
      timestamp: new Date().toISOString(),
    };
    const updatedNotes = [...(quote.scheduling_notes || []), newNote];
    await base44.entities.Quote.update(quote.id, { scheduling_notes: updatedNotes });
    toast.success('Message sent');
    setText('');
    setSaving(false);
    if (onNoteAdded) onNoteAdded(updatedNotes);
  };

  const unreadCount = notes.length;

  return (
    <div className="border-t">
      <button
        className="w-full px-6 py-3 flex items-center justify-between hover:bg-muted/20 transition-colors"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-violet-500" />
          <span className="text-sm font-semibold text-violet-800">Job Notes</span>
          {unreadCount > 0 && (
            <span className="text-xs bg-violet-100 text-violet-700 border border-violet-200 rounded-full px-2 py-0.5 font-semibold">
              {unreadCount}
            </span>
          )}
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-6 pb-4 space-y-3">
          {/* Messages */}
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {notes.length === 0 ? (
              <p className="text-xs text-muted-foreground italic text-center py-4">No messages yet. Start the conversation below.</p>
            ) : (
              notes.map((note, i) => {
                const isMe = note.author === user?.full_name || note.author === user?.email;
                return (
                  <div key={i} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                    <div className={`max-w-[80%] rounded-xl px-3 py-2 text-sm ${isMe ? 'bg-violet-600 text-white rounded-br-sm' : 'bg-muted text-foreground rounded-bl-sm'}`}>
                      {note.text}
                    </div>
                    <span className="text-[10px] text-muted-foreground mt-0.5 px-1">
                      {note.author}{note.timestamp ? ` · ${format(new Date(note.timestamp), 'MMM d, h:mm a')}` : ''}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          {/* Input */}
          <div className="flex gap-2">
            <input
              type="text"
              value={text}
              onChange={e => setText(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSend()}
              placeholder="Type a message to scheduling..."
              className="flex-1 text-sm border border-input rounded-lg px-3 py-2 bg-background focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <Button size="sm" onClick={handleSend} disabled={saving || !text.trim()} className="bg-violet-600 hover:bg-violet-700 text-white shrink-0">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}