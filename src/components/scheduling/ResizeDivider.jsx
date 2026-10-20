import React from 'react';
import { GripVertical } from 'lucide-react';

/**
 * Draggable vertical divider between two side-by-side panes.
 * Drag it left/right to change the width of the right-hand pane.
 */
export default function ResizeDivider({ getBounds, onResize }) {
  const handlePointerDown = (e) => {
    e.preventDefault();
    const bounds = getBounds();
    if (!bounds) return;

    const move = (ev) => onResize(bounds.right - ev.clientX, bounds.width);
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      document.body.style.userSelect = '';
    };

    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      title="Drag to resize"
      onPointerDown={handlePointerDown}
      className="group relative w-3 shrink-0 cursor-col-resize touch-none select-none flex items-center justify-center"
    >
      <div className="w-px h-full bg-border group-hover:bg-amber-400 transition-colors" />
      <div className="absolute top-1/2 -translate-y-1/2 h-9 w-3.5 rounded-sm border bg-background shadow-sm flex items-center justify-center text-muted-foreground group-hover:text-amber-600 group-hover:border-amber-300 transition-colors">
        <GripVertical className="w-3 h-3" />
      </div>
    </div>
  );
}