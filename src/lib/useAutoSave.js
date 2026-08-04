import { useEffect, useRef, useState } from 'react';

const DEFAULT_DEBOUNCE_DELAY = 5000; // 5 seconds

/**
 * Detects whether any Radix-based popover / select / dropdown menu is currently
 * open in the document. When the autosave timer fires while one of these is open,
 * we postpone the save — running it now would trigger a re-render that closes the
 * menu mid-interaction and prevents the user from selecting an option.
 */
function isAnyPopoverOpen() {
  if (typeof document === 'undefined') return false;
  return !!document.querySelector(
    '[data-radix-popper-content-wrapper]:not([data-state="closed"])'
  );
}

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

    const schedule = () => {
      timeoutRef.current = setTimeout(async () => {
        // Delay the save while a dropdown / popover is open so we don't
        // yank the menu out from under the user mid-selection.
        if (isAnyPopoverOpen()) {
          setAutoSaveStatus('idle');
          schedule();
          return;
        }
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
    };

    // Debounce: schedule save after delay
    schedule();

    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [shouldSave, debounceDelay, saveCallback, ...dependencies]);

  return autoSaveStatus;
}