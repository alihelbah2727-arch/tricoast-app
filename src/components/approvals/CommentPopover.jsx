import React, { useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { MessageSquare, Check, Loader2 } from 'lucide-react';

/**
 * A message icon that opens a popover to view/add/edit a comment string.
 * Props:
 *   comment     - current comment string (may be empty/null)
 *   onSave      - async (newComment: string) => void
 *   readOnly    - if true, icon still shows the comment but textarea is disabled
 */
export default function CommentPopover({ comment, onSave, readOnly = false }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(comment || '');
  const [saving, setSaving] = useState(false);

  const handleOpen = (val) => {
    if (val) setDraft(comment || '');
    setOpen(val);
  };

  const handleSave = async () => {
    setSaving(true);
    await onSave(draft.trim());
    setSaving(false);
    setOpen(false);
  };

  const hasComment = !!(comment && comment.trim());

  return (
    <Popover open={open} onOpenChange={handleOpen}>
      <PopoverTrigger asChild>
        <button
          className={`relative inline-flex items-center justify-center w-7 h-7 rounded-md transition-colors hover:bg-muted ${hasComment ? 'text-primary' : 'text-muted-foreground hover:text-foreground'}`}
          title={hasComment ? comment : 'Add comment'}
        >
          <MessageSquare className="w-4 h-4" />
          {hasComment && (
            <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-primary" />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-3" align="end">
        <p className="text-xs font-semibold text-muted-foreground mb-2">Comment</p>
        <Textarea
          value={draft}
          onChange={e => setDraft(e.target.value)}
          placeholder="Add a comment..."
          rows={3}
          className="text-sm resize-none"
          disabled={readOnly || saving}
        />
        {!readOnly && (
          <div className="flex justify-end gap-2 mt-2">
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSave} disabled={saving} className="gap-1.5">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              Save
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}