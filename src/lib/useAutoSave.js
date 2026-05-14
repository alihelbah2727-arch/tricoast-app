import { useEffect, useRef, useState } from 'react';

const DEFAULT_DEBOUNCE_DELAY = 3000; // 3 seconds

export function useAutoSave(
  shouldSave,
  saveCallback,
  debounceDelay = DEFAULT_DEBOUNCE_DELAY,
  dependencies = []
) {
  const [autoSaveStatus, setAutoSaveStatus] = useState('idle'); // idle, saving, saved, error
  const timeoutRef = useRef(null);
  const isSavingRef = useRef(false);

  useEffect(() => {
    if (!shouldSave || isSavingRef.current) return;

    // Clear previous timeout
    if (timeoutRef.current) clearTimeout(timeoutRef.current);

    // Set status to indicate pending save
    setAutoSaveStatus('idle');

    // Debounce: schedule save after delay
    timeoutRef.current = setTimeout(async () => {
      if (!shouldSave) return;

      isSavingRef.current = true;
      setAutoSaveStatus('saving');

      try {
        await saveCallback();
        setAutoSaveStatus('saved');
        // Clear "saved" indicator after 2 seconds
        setTimeout(() => setAutoSaveStatus('idle'), 2000);
      } catch (error) {
        console.error('Auto-save failed:', error);
        setAutoSaveStatus('error');
        // Retry after 5 seconds on error
        setTimeout(() => setAutoSaveStatus('idle'), 5000);
      } finally {
        isSavingRef.current = false;
      }
    }, debounceDelay);

    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [shouldSave, debounceDelay, saveCallback, ...dependencies]);

  return autoSaveStatus;
}