import { useEffect, useRef, useCallback } from 'react';

const DEFAULT_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes

export function useInactivityTimeout({ onTimeout, timeoutMs = DEFAULT_TIMEOUT_MS, isEnabled = true }) {
  const timeoutRef = useRef(null);
  const lastActivityRef = useRef(Date.now());

  const resetTimer = useCallback(() => {
    if (!isEnabled) return;
    
    lastActivityRef.current = Date.now();
    
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    timeoutRef.current = setTimeout(() => {
      const inactiveDuration = Date.now() - lastActivityRef.current;
      if (inactiveDuration >= timeoutMs) {
        onTimeout();
      }
    }, timeoutMs);
  }, [onTimeout, timeoutMs, isEnabled]);

  useEffect(() => {
    if (!isEnabled) {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      return;
    }

    const events = ['mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    
    const handleActivity = () => {
      resetTimer();
    };

    events.forEach(event => {
      window.addEventListener(event, handleActivity);
    });

    resetTimer();

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      events.forEach(event => {
        window.removeEventListener(event, handleActivity);
      });
    };
  }, [isEnabled, resetTimer]);

  const clearTimer = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  return { resetTimer, clearTimer };
}