import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { MessageSquare, ChevronDown, ChevronRight } from 'lucide-react';
import QuoteComments from '@/components/quote/QuoteComments';
import { firstNameOf } from '@/lib/displayName';

export default function JobDiscussionPanel({ quoteId, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const { data: comments = [] } = useQuery({
    queryKey: ['quoteComments-tree', quoteId],
    queryFn: () => base44.entities.QuoteComment.filter({ quote_id: quoteId }, '-created_date', 200),
    enabled: !!quoteId,
    staleTime: 15000,
  });

  const count = comments.length;
  const last = comments[0];

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <button
        className="w-full flex items-center gap-2 px-3 py-2 hover:bg-muted/30 transition-colors text-left"
        onClick={() => setOpen(o => !o)}
      >
        {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
        <MessageSquare className="w-4 h-4 text-muted-foreground" />
        <span className="font-semibold text-sm flex-1">Internal Discussion</span>
        {count > 0 && (
          <span className="text-[10px] font-medium bg-primary/10 text-primary rounded-full px-2 py-0.5">{count}</span>
        )}
      </button>
      {!open && last && (
        <div className="px-3 pb-2 -mt-1 text-xs text-muted-foreground truncate">
          <span className="font-medium text-foreground">{firstNameOf(last.author_name) || last.author_email?.split('@')[0]}:</span>{' '}
          {last.message}
        </div>
      )}
      {open && (
        <div className="px-3 pb-3 border-t border-border/60 pt-3">
          <QuoteComments quoteId={quoteId} />
        </div>
      )}
    </div>
  );
}