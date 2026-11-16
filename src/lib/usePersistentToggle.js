import { useCallback, useState } from 'react';

const PREFIX = 'tricoast:panel:';

/**
 * Like useState(false) for a collapsible panel, but the open/closed state is
 * remembered in localStorage so the panel stays the way the user left it on
 * their next visit.
 */
export default function usePersistentToggle(key, defaultValue = false) {
  const storageKey = `${PREFIX}${key}`;

  const [value, setValue] = useState(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw === '1') return true;
      if (raw === '0') return false;
    } catch {
      // storage unavailable (private mode / blocked) — fall back to the default
    }
    return defaultValue;
  });

  const set = useCallback(
    (next) => {
      setValue((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        try {
          window.localStorage.setItem(storageKey, resolved ? '1' : '0');
        } catch {
          // ignore write failures
        }
        return resolved;
      });
    },
    [storageKey]
  );

  return [value, set];
}