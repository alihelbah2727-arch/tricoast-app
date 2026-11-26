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
    // used to re-check it every 30 seconds on every page — one settings read per
    // tab per poll, which helped push the app-wide entity-read budget over its
    // limit and got reads on other pages turned away. An admin toggle still
    // updates every open tab immediately through the shared query cache.
    refetchInterval: 120_000,
    staleTime: 120_000,
    refetchOnWindowFocus: false,
  });

  const active = !!query.data?.active;
  useEffect(() => {
    setReadOnlyState(active);
  }, [active]);

  return query.data || { active: false };
}