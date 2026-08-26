import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';

const IS_TOUCH = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);

export default function PullToRefresh({ onRefresh, children }) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startY = useRef(0);
  const pulling = useRef(false);
  const pullRef = useRef(0);

  useEffect(() => { pullRef.current = pull; }, [pull]);

  useEffect(() => {
    if (!IS_TOUCH) return;
    const onTouchStart = (e) => {
      const sc = document.scrollingElement || document.documentElement;
      if ((sc.scrollTop || window.scrollY) <= 0 && !refreshing) {
        startY.current = e.touches[0].clientY;
        pulling.current = true;
      } else {
        pulling.current = false;
      }
    };
    const onTouchMove = (e) => {
      if (!pulling.current || refreshing) return;
      const dy = e.touches[0].clientY - startY.current;
      if (dy > 0) setPull(Math.min(dy * 0.5, 80));
    };
    const onTouchEnd = async () => {
      if (!pulling.current) return;
      pulling.current = false;
      if (pullRef.current > 55) {
        setRefreshing(true);
        setPull(40);
        try { await onRefresh?.(); } finally {
          setRefreshing(false);
          setPull(0);
        }
      } else {
        setPull(0);
      }
    };
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd);
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [refreshing, onRefresh]);

  // Non-touch (desktop) devices get a plain pass-through — zero layout impact.
  if (!IS_TOUCH) return <>{children}</>;

  const showIndicator = pull > 0 || refreshing;

  return (
    <div style={{ transform: `translateY(${pull}px)`, transition: pulling.current ? 'none' : 'transform 0.2s ease' }}>
      <div className="flex justify-center items-center overflow-hidden" style={{ height: pull || (refreshing ? 40 : 0), opacity: showIndicator ? 1 : 0 }}>
        <Loader2 className="w-5 h-5 text-primary animate-spin" />
      </div>
      {children}
    </div>
  );
}