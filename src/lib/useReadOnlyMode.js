import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { setReadOnlyState } from '@/lib/readOnlyModeState';

/**
 * useReadOnlyMode — polls backend for current Read-Only Mode state, keeps the
 * module-level flag in readOnlyModeState.js synced so the Proxy wrap on
 * base44.entities throws on writes immediately, and returns the state for
 * UI consumption.
 */
export function useReadOnlyMode() {
  const query = useQuery({
    queryKey: ['readOnlyMode'],
    queryFn: async () => {
      try {
        const res = await base44.functions.invoke('setReadOnlyMode', {});
        return res.data?.state || { active: false };
      } catch {
        return { active: false };
      }
    },
    // Read-only mode only changes when an admin switches it, but every open tab
    // used to re-check it on a short timer — one settings read per tab per poll,
    // which helped push the app-wide entity-read budget over its limit and got
    // reads on other pages turned away. The server also remembers the answer for
    // a minute, so a room full of idle tabs costs almost nothing. An admin toggle
    // still updates every open tab immediately through the shared query cache.
    refetchInterval: 300_000,
    staleTime: 300_000,
    refetchOnWindowFocus: false,
  });

  const active = !!query.data?.active;
  useEffect(() => {
    setReadOnlyState(active);
  }, [active]);

  return query.data || { active: false };
}