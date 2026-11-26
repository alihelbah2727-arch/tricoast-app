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
      // Nothing to fetch when nobody is signed in: asking anyway made the helper
      // answer "authentication required" and logged a failure on the dashboards.
      if (!(await base44.auth.isAuthenticated())) return [];
      // Prefer the server-side helper: it uses the service role, so it
      // returns the full directory for EVERY authenticated role (admin,
      // data_admin, sales_manager, …) without being clipped by User RLS.
      try {
        const res = await base44.functions.invoke('listAllUsers');
        const users = res?.data?.users || res?.users || [];
        if (Array.isArray(users) && users.length > 0) return users;
      } catch (e) {
        // fall through to the direct list
      }
      // Fallback for admins (or if the function is unavailable): admins can
      // list every user directly through the built-in User entity.
      try {
        const direct = await base44.entities.User.list('-created_date', 300);
        if (Array.isArray(direct) && direct.length > 0) return direct;
      } catch (e) {
        // ignore
      }
      return [];
    },
    staleTime: 60_000,
  });
}