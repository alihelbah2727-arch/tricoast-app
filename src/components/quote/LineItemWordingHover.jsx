import React from 'react';

/**
 * Wraps a line item cell.
 *
 * It used to show a hover tooltip with the full line item name, because the cell cut
 * the name off. New UI: the cell now shows the name in full (it wraps), so the tooltip
 * only repeated what was already on screen and has been removed. The wrapper stays so
 * the cell keeps its width in the row.
 */
export default function LineItemWordingHover({ children }) {
  return <div className="min-w-0 w-full">{children}</div>;
}
