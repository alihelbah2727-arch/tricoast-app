import React from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { MessageSquare } from 'lucide-react';
import { useCommentSidebar } from '@/lib/CommentSidebarContext';
import QuoteComments from '@/components/quote/QuoteComments';

export default function CommentSidebar() {
  const { open, quoteId, quoteLabel, closeComments } = useCommentSidebar();

  return (
    <Sheet open={open} onOpenChange={val => !val && closeComments()}>
      <SheetContent side="right" className="w-[420px] sm:w-[480px] flex flex-col p-0">
        <SheetHeader className="px-6 py-4 border-b flex-shrink-0">
          <SheetTitle className="flex items-center gap-2 text-base">
            <MessageSquare className="w-4 h-4 text-muted-foreground" />
            Internal Discussion
            {quoteLabel && (
              <span className="text-xs font-normal text-muted-foreground ml-1">— {quoteLabel}</span>
            )}
          </SheetTitle>
        </SheetHeader>
        <div className="flex-1 overflow-hidden px-4 py-4">
          {quoteId ? (
            <QuoteComments quoteId={quoteId} />
          ) : (
            <p className="text-sm text-muted-foreground text-center mt-10">No quote selected.</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}