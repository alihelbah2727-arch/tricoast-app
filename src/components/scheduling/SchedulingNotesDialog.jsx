import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2, Plus, StickyNote, X } from 'lucide-react';

/**
 * Scheduling notes for one job. Saves to Quote.scheduling_notes and keeps its
 * own list in state, so a saved or deleted note shows up immediately instead of
 * waiting for the quote record to be refetched. `onNotesChange` reports the new
 * list upward so the Notes count on the action button stays in step.
 */
export default function SchedulingNotesDialog({ open, onOpenChange, quote, onNotesChange }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [notes, setNotes] = useState(quote.scheduling_notes || []);
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Pick up notes changed elsewhere once the quote record itself refreshes.
  useEffect(() => {
    setNotes(quote.scheduling_notes || []);
  }, [quote.id, quote.updated_date]);

  const persist = async (updated) => {
    await base44.entities.Quote.update(quote.id, { scheduling_notes: updated });
    setNotes(updated);
    onNotesChange?.(updated);
    queryClient.invalidateQueries({ queryKey: ['quotes'] });
    queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
    queryClient.invalidateQueries({ queryKey: ['quote', quote.id] });
  };

  const saveNote = async () => {
    if (!noteText.trim()) return;
    setSavingNote(true);
    const newEntry = {
      text: noteText.trim(),
      author: user?.full_name || user?.email || 'Unknown',
      timestamp: new Date().toISOString(),
    };
    try {
      await persist([newEntry, ...notes]);
      setNoteText('');
      toast.success('Note saved');
    } catch {
      toast.error('Failed to save note');
    } finally {
      setSavingNote(false);
    }
  };

  const deleteNote = async (idx) => {
    try {
      await persist(notes.filter((_, i) => i !== idx));
      toast.success('Note removed');
    } catch {
      toast.error('Failed to remove note');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <StickyNote className="w-4 h-4" />
            Scheduling Notes — {quote.customer_name}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex flex-col gap-2">
            <Textarea
              value={noteText}
              onChange={e => setNoteText(e.target.value)}
              placeholder="Add a scheduling note..."
              className="text-sm resize-none"
              rows={3}
            />
            <Button size="sm" className="self-end gap-1.5" onClick={saveNote} disabled={!noteText.trim() || savingNote}>
              {savingNote ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Add Note
            </Button>
          </div>
          {notes.length === 0 ? (
            <p className="text-sm text-muted-foreground italic text-center py-4">No notes yet.</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {notes.map((note, idx) => (
                <div key={idx} className="flex gap-2 p-3 rounded-lg border bg-muted/20 group">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm whitespace-pre-wrap">{note.text}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {note.author} · {note.timestamp ? format(new Date(note.timestamp), 'MMM d, yyyy · h:mm a') : ''}
                    </p>
                  </div>
                  <button onClick={() => deleteNote(idx)} className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive shrink-0">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}