import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * Wraps a line item cell and shows a hover tooltip with just the line item name,
 * so the full (untruncated) name is visible at a glance.
 */
export default function LineItemWordingHover({ item, children }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const wrapRef = useRef(null);

  const name = item?.line_item_name;
  if (!name) return children;

  const handleEnter = () => {
    if (!wrapRef.current) return;
    const r = wrapRef.current.getBoundingClientRect();
    setPos({ top: r.bottom + 6, left: r.left });
    setOpen(true);
  };

  return (
    <div ref={wrapRef} className="min-w-0 w-full" onMouseEnter={handleEnter} onMouseLeave={() => setOpen(false)}>
      {children}
      {open && createPortal(
        <div
          className="fixed z-40 max-w-[92vw] rounded-md border border-border bg-popover text-popover-foreground shadow-lg px-2.5 py-1.5 text-xs"
          style={{ top: pos.top, left: pos.left }}
        >
          {name}
        </div>,
        document.body
      )}
    </div>
  );
}