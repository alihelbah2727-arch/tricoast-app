import React, { useMemo, useRef, useState, useLayoutEffect } from 'react';
import { differenceInDays } from 'date-fns';

const ROW_H = 20; // h-5
const GAP = 4;    // space-y-1

/**
 * Absolute overlay that draws elbow connectors between tasks linked via `depends_on`.
 * Measures its own width so arrow geometry matches the bar grid exactly.
 */
export default function GanttDependencies({ trades, windowStart, daysVisible }) {
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => {
      for (const e of entries) setWidth(e.contentRect.width);
    });
    ro.observe(el);
    setWidth(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);

  const height = trades.length * (ROW_H + GAP);

  const arrows = useMemo(() => {
    if (!width) return [];
    const idToIndex = {};
    trades.forEach((tr, i) => { if (tr.taskId) idToIndex[tr.taskId] = i; });
    const out = [];
    trades.forEach((tr, di) => {
      (tr.dependsOn || []).forEach(depId => {
        const pi = idToIndex[depId];
        if (pi == null || pi === di) return;
        const pred = trades[pi];
        const predEndOffset = differenceInDays(pred.end, windowStart);
        const depStartOffset = differenceInDays(tr.start, windowStart);
        // skip if both ends are fully outside the visible window
        if (predEndOffset < 0 && depStartOffset < 0) return;
        if (predEndOffset >= daysVisible && depStartOffset >= daysVisible) return;
        const px = (Math.max(0, Math.min(daysVisible, predEndOffset)) / daysVisible) * width;
        const dx = (Math.max(0, Math.min(daysVisible, depStartOffset)) / daysVisible) * width;
        const py = pi * (ROW_H + GAP) + ROW_H / 2;
        const dy = di * (ROW_H + GAP) + ROW_H / 2;
        out.push({ px, dx, py, dy });
      });
    });
    return out;
  }, [trades, width, windowStart, daysVisible]);

  return (
    <div ref={wrapRef} className="absolute inset-x-0.5 top-0 pointer-events-none z-10" style={{ height }}>
      {width > 0 && arrows.length > 0 && (
        <svg width={width} height={height} className="block" style={{ overflow: 'visible' }}>
          {arrows.map((a, i) => {
            const elbowX = Math.min(a.px + 10, a.dx);
            const headX = a.dx;
            const d = `M ${a.px} ${a.py} L ${elbowX} ${a.py} L ${elbowX} ${a.dy} L ${headX - 4} ${a.dy}`;
            return (
              <g key={i} stroke="rgb(100 116 139)" fill="none" strokeWidth={1.5} opacity={0.8}>
                <path d={d} strokeLinecap="round" strokeLinejoin="round" />
                <path d={`M ${headX - 4} ${a.dy - 3} L ${headX} ${a.dy} L ${headX - 4} ${a.dy + 3}`} strokeLinecap="round" strokeLinejoin="round" />
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}