// A note that is clamped to two lines until the reader asks for the rest.
// The expand control only appears when the text actually overflows the clamp,
// so short notes keep the compact activity row untouched.
import React, { useEffect, useRef, useState } from 'react';

const CLAMP_LINES = 2;

export default function ExpandableNote({ text, className = '' }) {
  const ref = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);

  // A different note in the same row (realtime refresh) starts collapsed again.
  useEffect(() => {
    setExpanded(false);
  }, [text]);

  useEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    const measure = () => {
      // Measure the unclamped height: line-clamp makes scrollHeight unreliable
      // in some browsers, so flip the clamp off for the synchronous read.
      const clamped = el.style.webkitLineClamp;
      const box = el.style.display;
      el.style.webkitLineClamp = 'unset';
      el.style.display = 'block';
      const fullHeight = el.scrollHeight;
      el.style.webkitLineClamp = clamped;
      el.style.display = box;
      const lineHeight = parseFloat(window.getComputedStyle(el).lineHeight) || 16;
      setOverflowing(fullHeight > lineHeight * CLAMP_LINES + 1);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [text, expanded]);

  const showToggle = overflowing || expanded;

  return (
    <div className={className}>
      <p ref={ref} className={`whitespace-pre-wrap ${expanded ? '' : 'line-clamp-2'}`}>
        {text}
      </p>
      {showToggle && (
        <button
          type="button"
          onClick={() => setExpanded(v => !v)}
          className="mt-0.5 text-[11px] font-medium text-primary hover:underline"
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  );
}