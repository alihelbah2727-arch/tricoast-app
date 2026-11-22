import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { MessageSquare } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import QuoteComments from '@/components/quote/QuoteComments';

export default function InlineDiscussionCell({ quoteId }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const { data: comments = [] } = useQuery({
    queryKey: ['quoteComments-dashboard', quoteId],
    queryFn: () => base44.entities.QuoteComment.filter({ quote_id: quoteId }, '-created_date', 1),
    enabled: !!quoteId && hovered,
    staleTime: 30000,
  });

  const latestComment = comments[0];
  const text = latestComment?.message || '';
  const isLong = text.length > 80;
  const [expanded, setExpanded] = useState(false);

  if (!latestComment) {
    return (
      <div className="flex items-center gap-1 group/notes max-w-[200px]" onClick={e => e.stopPropagation()} onMouseEnter={() => setHovered(true)}>
        <span className="text-xs text-muted-foreground/50 italic">No discussion</span>
        <button onClick={(e) => { e.stopPropagation(); setDialogOpen(true); }} className="opacity-0 group-hover/notes:opacity-100 transition-opacity text-primary hover:underline shrink-0 text-xs">Add</button>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <DialogHeader><DialogTitle>Comments</DialogTitle></DialogHeader>
            <div className="flex-1 overflow-hidden mt-4"><QuoteComments quoteId={quoteId} /></div>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-1 group/notes max-w-[200px]" onClick={e => e.stopPropagation()} onMouseEnter={() => setHovered(true)}>
      <div className="flex-1 min-w-0">
        <p className={`text-xs text-muted-foreground whitespace-pre-wrap ${expanded ? '' : 'line-clamp-2'}`}>
          <span className="font-medium text-foreground">{latestComment.author_name?.split(' ')[0] || latestComment.author_email?.split('@')[0]}:</span> {text}
        </p>
        {isLong && <button onClick={() => setExpanded(v => !v)} className="text-xs text-primary hover:underline mt-0.5">{expanded ? 'less' : 'more'}</button>}
      </div>
      <button onClick={(e) => { e.stopPropagation(); setDialogOpen(true); }} className="opacity-0 group-hover/notes:opacity-100 transition-opacity text-muted-foreground hover:text-foreground shrink-0 mt-0.5 p-0.5" title="View discussion">
        <MessageSquare className="w-3 h-3" />
      </button>
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
          <DialogHeader><DialogTitle>Comments</DialogTitle></DialogHeader>
          <div className="flex-1 overflow-hidden mt-4"><QuoteComments quoteId={quoteId} /></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}