import React, { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Compact collapsible section used for the Quote Builder's secondary details.
 * Header is a tight uppercase label row; the body only renders while open.
 * Can be used controlled (pass `open` + `onOpenChange`) or uncontrolled.
 */
export default function CollapsibleCard({
  title,
  hint,
  anchorId,
  defaultOpen = false,
  open,
  openSignal,
  onOpenChange,
  children,
}) {
  const [internal, setInternal] = useState(defaultOpen);

  // Opens the card when the page's tab bar navigates to this section.
  useEffect(() => {
    if (openSignal) setInternal(true);
  }, [openSignal]);

  const isControlled = open !== undefined;
  const isOpen = isControlled ? open : internal;

  const setOpen = (next) => {
    if (isControlled) onOpenChange?.(next);
    else setInternal(next);
  };

  return (
    <section
      id={anchorId}
      className="scroll-mt-24 overflow-hidden rounded-[10px] border border-[#e3ddd1] bg-white shadow-[0_1px_3px_rgba(38,54,74,0.06)]"
    >
      <button
        type="button"
        onClick={() => setOpen(!isOpen)}
        className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[#faf8f3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#dc673d]"
      >
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#26364a]">{title}</span>
          {hint && <span className="truncate text-[11px] font-normal normal-case tracking-normal text-[#6b7788]">{hint}</span>}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-[#6b7788] transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>
      {isOpen && <div className="border-t border-[#eee8dc] px-4 py-3">{children}</div>}
    </section>
  );
}