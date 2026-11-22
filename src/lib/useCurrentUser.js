import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';

/**
 * The signed-in user, shared app-wide.
 *
 * The auth provider already holds the user for every screen inside the app, so
 * this returns that record with NO request. The single shared query (one key,
 * long staleTime) only runs for the rare component that needs the user before
 * the provider has it (a public page, or a screen rendered outside the app
 * shell) — and because every caller shares the same key, several components
 * mounting at once still produce one request, not one each.
 */
export const CURRENT_USER_QUERY_KEY = ['current-user'];

export function useCurrentUser({ enabled = true, staleTime = 5 * 60_000 } = {}) {
  const { user } = useAuth();
  const { data, isLoading, refetch } = useQuery({
    queryKey: CURRENT_USER_QUERY_KEY,
    queryFn: () => base44.auth.me(),
    enabled: enabled && !user,
    staleTime,
  });

  return {
    user: user ?? data ?? null,
    isLoading: !user && isLoading,
    refetch,
  };
}