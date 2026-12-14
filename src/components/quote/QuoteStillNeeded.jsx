import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, ChevronUp, ArrowRight } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/**
 * New UI: sits beside the Save button on a quote and says, all the time, what is still
 * needed before the quote can be saved. Pressing Save with something missing opens it.
 * Each item jumps to the part of the quote where it is filled in.
 */
export default function QuoteStillNeeded({ needed = [], later = [], openSignal = 0 }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef(null);
  // The quote editor draws two Save bars (wide screens and phones) and hides one of them.
  // Only the list beside the Save button that is actually on screen opens.
  useEffect(() => { if (openSignal && triggerRef.current && triggerRef.current.offsetParent !== null) setOpen(true); }, [openSignal]);

  const go = (section) => {
    setOpen(false);
    document.getElementById(`section-${section}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const ok = needed.length === 0;
  if (ok && later.length === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400" data-testid="quote-still-needed">
        <CheckCircle2 className="h-3.5 w-3.5" /> Nothing missing
      </span>
    );
  }

  const Item = ({ item, strong }) => (
    <li>
      <button type="button" onClick={() => go(item.section)} className="group flex w-full items-start gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted">
        <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${strong ? 'bg-destructive' : 'bg-muted-foreground'}`} />
        <span className="flex-1 text-foreground">{item.text}</span>
        <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100" />
      </button>
    </li>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          data-testid="quote-still-needed"
          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-semibold ${ok ? 'border-border text-muted-foreground hover:text-foreground' : 'border-destructive/50 bg-destructive/10 text-destructive'}`}
        >
          {ok ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> : <AlertCircle className="h-3.5 w-3.5" />}
          {ok ? `Ready to save · ${later.length} needed later` : `${needed.length} thing${needed.length === 1 ? '' : 's'} needed to save`}
          <ChevronUp className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-[26rem] p-3" data-testid="quote-still-needed-list">
        {needed.length > 0 && (
          <>
            <p className="px-2 text-xs font-semibold uppercase tracking-wide text-destructive">Needed before this quote can be saved</p>
            <ul className="mt-1">{needed.map((n, i) => <Item key={`${n.key}-${i}`} item={n} strong />)}</ul>
          </>
        )}
        {later.length > 0 && (
          <>
            <p className={`px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground ${needed.length ? 'mt-3 border-t pt-3' : ''}`}>Not needed to save, but needed later</p>
            <ul className="mt-1">{later.map((n, i) => <Item key={`${n.key}-${i}`} item={n} />)}</ul>
          </>
        )}
        <p className="mt-2 px-2 text-[11px] text-muted-foreground">Click an item to go to where it is filled in.</p>
      </PopoverContent>
    </Popover>
  );
}
