import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';

const THRESHOLD = 55;
const MAX_PULL = 80;
const RESISTANCE = 0.42;

export default function PullToRefresh({ children }) {
  const queryClient = useQueryClient();
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const startY = useRef(0);
  const pulling = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setEnabled(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);

  const onTouchStart = useCallback((e) => {
    if (!enabled || refreshing) return;
    if (window.scrollY <= 0) {
      startY.current = e.touches[0].clientY;
      pulling.current = true;
    } else {
      pulling.current = false;
    }
  }, [enabled, refreshing]);

  const onTouchMove = useCallback((e) => {
    if (!enabled || !pulling.current || refreshing) return;
    const delta = e.touches[0].clientY - startY.current;
    if (delta > 0 && window.scrollY <= 0) {
      setPull(Math.min(delta * RESISTANCE, MAX_PULL));
    }
  }, [enabled, refreshing]);

  const onTouchEnd = useCallback(async () => {
    if (!enabled || !pulling.current) return;
    pulling.current = false;
    if (pull > THRESHOLD) {
      setRefreshing(true);
      setPull(60);
      try {
        await queryClient.invalidateQueries();
        await new Promise((r) => setTimeout(r, 350));
      } finally {
        setRefreshing(false);
        setPull(0);
      }
    } else {
      setPull(0);
    }
  }, [enabled, pull, refreshing, queryClient]);

  const indicatorHeight = refreshing ? 56 : pull;

  return (
    <div
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      <div
        className="flex items-center justify-center overflow-hidden"
        style={{
          height: indicatorHeight,
          transition: pulling.current || refreshing ? 'none' : 'height 0.2s ease',
        }}
      >
        {(pull > 4 || refreshing) && (
          <RefreshCw
            className={`w-5 h-5 text-primary ${refreshing ? 'animate-spin' : ''}`}
            style={{ transform: `rotate(${pull * 4}deg)` }}
          />
        )}
      </div>
      {children}
    </div>
  );
}