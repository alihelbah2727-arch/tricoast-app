import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

/**
 * Returns the full user list regardless of the caller's role.
 *
 * Admins can list every user directly through the built-in User entity
 * (admins have read on all users); we try that first so the table
 * populates even if the server-side helper is unavailable.
 * Non-admin roles (e.g. data_admin, sales_manager) whose `User.list()`
 * is restricted by RLS to their own record fall back to the
 * `listAllUsers` backend function, which uses the service role to
 * return every user.
 */
export function useAllUsers(_unused, options) {
  return useQuery({
    queryKey: ['all-users-server'],
    enabled: options?.enabled ?? true,
    queryFn: async () => {
      try {
        const direct = await base44.entities.User.list('-created_date', 300);
        if (Array.isArray(direct) && direct.length > 1) return direct;
      } catch (e) {
        // fall through to the server-side function
      }
      try {
        const res = await base44.functions.invoke('listAllUsers');
        return res?.data?.users || res?.users || [];
      } catch (e) {
        return [];
      }
    },
    staleTime: 60_000,
  });
}