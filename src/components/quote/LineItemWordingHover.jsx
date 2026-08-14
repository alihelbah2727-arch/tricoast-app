import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * Wraps a line item cell and shows a hover tooltip with ALL the item's wording
 * (general description + per-trade descriptions + scope prices) at a glance,
 * without needing to expand the row.
 */
export default function LineItemWordingHover({ item, hideTradeDetails = false, children }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const wrapRef = useRef(null);

  const allSections = [
    { label: 'Description', value: item?.description },
    { label: 'Labour', value: item?.labour_description, trade: true },
    { label: 'Plumbing', value: item?.plumbing_description, trade: true },
    { label: 'Electrical', value: item?.electrical_description, trade: true },
    { label: 'HVAC', value: item?.hvac_description, trade: true },
  ];
  const sections = allSections
    .filter(s => s.value && String(s.value).trim())
    .filter(s => !hideTradeDetails || !s.trade);

  const scopePrices = item?.scope_labour_prices || {};
  const scopeEntries = hideTradeDetails
    ? []
    : Object.entries(scopePrices).filter(([, v]) => Number(v) > 0);

  const hasAnyWording = sections.length > 0 || scopeEntries.length > 0;

  const handleEnter = () => {
    if (!hasAnyWording || !wrapRef.current) return;
    const r = wrapRef.current.getBoundingClientRect();
    const tipWidth = 340;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - tipWidth - 8));
    setPos({ top: r.bottom + 6, left });
    setOpen(true);
  };

  return (
    <div ref={wrapRef} className="min-w-0 w-full" onMouseEnter={handleEnter} onMouseLeave={() => setOpen(false)}>
      {children}
      {open && createPortal(
        <div
          className="fixed z-40 w-[340px] max-w-[92vw] rounded-lg border border-border bg-popover text-popover-foreground shadow-xl p-3 space-y-2"
          style={{ top: pos.top, left: pos.left }}
        >
          <div className="font-semibold text-xs text-foreground truncate flex items-center gap-1.5">
            <span className="truncate">{item?.line_item_name || 'Line item'}</span>
            {item?.service_number && (
              <span className="text-[10px] font-normal text-muted-foreground shrink-0">#{item.service_number}</span>
            )}
          </div>
          <div className="space-y-2">
            {sections.map((s, i) => (
              <div key={i} className="space-y-0.5">
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">{s.label}</div>
                <div className="text-xs leading-relaxed whitespace-pre-wrap text-foreground/90">{s.value}</div>
              </div>
            ))}
          </div>
          {scopeEntries.length > 0 && (
            <div className="pt-1.5 border-t border-border">
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold mb-1">Scope Prices</div>
              <div className="flex flex-wrap gap-1.5">
                {scopeEntries.map(([k, v]) => (
                  <span key={k} className="text-[10px] bg-muted rounded px-1.5 py-0.5 font-medium">{k}: ${Number(v).toFixed(2)}</span>
                ))}
              </div>
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  );
}