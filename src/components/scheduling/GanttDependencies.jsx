import React, { useMemo, useRef, useState, useLayoutEffect } from 'react';
import { differenceInDays } from 'date-fns';

/**
 * Absolute overlay that draws elbow connectors between tasks linked via `depends_on`.
 * Measures the real rendered bar positions from the DOM (via `data-gantt-bar`)
 * so the arrowheads line up with the bars exactly — including when rows have
 * baseline sub-rows that make some rows taller than the base pitch.
 */
export default function GanttDependencies({ trades, windowStart, daysVisible }) {
  const wrapRef = useRef(null);
  const [geo, setGeo] = useState({ width: 0, height: 0, centers: {} });

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const parent = el.parentElement;
    if (!parent) return;

    const measure = () => {
      const parentRect = parent.getBoundingClientRect();
      const bars = parent.querySelectorAll('[data-gantt-bar]');
      const centers = {};
      bars.forEach(b => {
        const idx = b.getAttribute('data-gantt-bar');
        if (idx == null) return;
        const r = b.getBoundingClientRect();
        // Vertical center of the bar, in the overlay's coordinate space
        // (the overlay is absolute inset-0 of the same parent).
        centers[idx] = r.top - parentRect.top + r.height / 2;
      });
      setGeo({ width: parentRect.width, height: parent.scrollHeight, centers });
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [trades, windowStart, daysVisible]);

  const arrows = useMemo(() => {
    const { width, centers } = geo;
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

        // Predecessor's trailing edge = the END of its end-day cell (the bar's
        // right edge), hence +1. Dependent's leading edge = start of its
        // start-day cell. Both match getBarStyle's inclusive day math.
        const px = (Math.max(0, Math.min(daysVisible, predEndOffset + 1)) / daysVisible) * width;
        const dx = (Math.max(0, Math.min(daysVisible, depStartOffset)) / daysVisible) * width;

        const py = centers[pi] ?? pi * 24;
        const dy = centers[di] ?? di * 24;
        out.push({ px, dx, py, dy });
      });
    });
    return out;
  }, [trades, geo, windowStart, daysVisible]);

  return (
    <div ref={wrapRef} className="absolute inset-0 top-0 pointer-events-none z-10" style={{ height: geo.height || undefined }}>
      {geo.width > 0 && arrows.length > 0 && (
        <svg width={geo.width} height={geo.height} className="block" style={{ overflow: 'visible' }}>
          {arrows.map((a, i) => {
            // Elbow that always sits a little past the predecessor's right edge,
            // but never past the dependent's start (collapses to an L when bars
            // are adjacent so the line never back-tracks).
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