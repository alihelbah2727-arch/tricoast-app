import { useEffect, useRef, useState } from 'react';

const DEFAULT_DEBOUNCE_DELAY = 5000; // 5 seconds

/**
 * Detects whether any Radix-based popover / select / dropdown menu is currently
 * open in the document. When the autosave timer fires while one of these is open,
 * we postpone the save — running it now would trigger a re-render that closes the
 * menu mid-interaction and prevents the user from selecting an option.
 */
function isAnyMenuOpen() {
  if (typeof document === 'undefined') return false;
  // Catches Radix popovers / selects / dropdown menus with a Popper wrapper.
  if (document.querySelector('[data-radix-popper-content-wrapper]:not([data-state="closed"])')) {
    return true;
  }
  // Catches Radix menus rendered without the Popper wrapper (e.g. select, dropdown-menu),
  // cmdk Command comboboxes, ARIA listboxes, and any other open floating UI.
  if (
    document.querySelector(
      '[data-state="open"][role="listbox"], ' +
      '[data-state="open"][role="combobox"], ' +
      '[data-state="open"][role="menu"], ' +
      '[cmdk-root][data-state="open"], ' +
      'div[role="listbox"]:not([hidden]), ' +
      'body:has([cmdk-root]:not([hidden]))'
    )
  ) {
    return true;
  }
  // Fallback: any element that has flagged itself as an open floating menu.
  if (document.querySelector('[data-floating-menu-open="true"]')) {
    return true;
  }
  return false;
}

function isAnyInFlightMenu() {
  return isAnyMenuOpen();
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
  const isScrollingRef = useRef(false);
  const scrollTimerRef = useRef(null);

  // Track active scrolling so an in-flight autosave doesn't re-render the page
  // while a dropdown is open mid-scroll (which would make the menu vanish).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const markScrolling = () => {
      isScrollingRef.current = true;
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = setTimeout(() => {
        isScrollingRef.current = false;
      }, 250);
    };
    window.addEventListener('scroll', markScrolling, { passive: true, capture: true });
    return () => {
      window.removeEventListener('scroll', markScrolling, { capture: true });
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!shouldSave || isSavingRef.current) return;

    // Clear previous timeout
    if (timeoutRef.current) clearTimeout(timeoutRef.current);

    // Set status to indicate pending save
    setAutoSaveStatus('idle');

    const schedule = () => {
      timeoutRef.current = setTimeout(async () => {
        // Delay the save while a dropdown / popover / combobox is open or while
        // the user is actively scrolling with one open — the re-render autosave
        // triggers would close the menu (or yank its anchor out from under it).
        if (isAnyInFlightMenu() || isScrollingRef.current) {
          setAutoSaveStatus('idle');
          schedule();
          return;
        }
        if (!shouldSave) return;

        isSavingRef.current = true;
        setAutoSaveStatus('saving');

        try {
          const ok = await saveCallback();
          if (ok === false) {
            // Save returned false = validation incomplete (expected while the
            // user is still editing). Don't flag as error and don't retry —
            // just go idle and let the next change re-schedule.
            setAutoSaveStatus('idle');
          } else {
            setAutoSaveStatus('saved');
            setTimeout(() => setAutoSaveStatus('idle'), 2000);
          }
        } catch (error) {
          console.error('Auto-save failed:', error);
          setAutoSaveStatus('error');
          isSavingRef.current = false;
          // Retry after 8 seconds on error. Re-scheduling (not just flipping to
          // 'idle') actually re-runs the save — otherwise a failed save sticks
          // as "save failed" until the user makes another edit.
          timeoutRef.current = setTimeout(async () => {
            isSavingRef.current = true;
            setAutoSaveStatus('saving');
            try {
              const ok = await saveCallback();
              if (ok === false) {
                setAutoSaveStatus('idle');
              } else {
                setAutoSaveStatus('saved');
                setTimeout(() => setAutoSaveStatus('idle'), 2000);
              }
            } catch (retryErr) {
              console.error('Auto-save retry failed:', retryErr);
              setAutoSaveStatus('error');
              setTimeout(() => setAutoSaveStatus('idle'), 5000);
            } finally {
              isSavingRef.current = false;
            }
          }, 8000);
          return;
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