import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

/**
 * Returns the full user list regardless of the caller's role.
 * Uses the `listAllUsers` backend function (service role) so non-admin
 * roles like data_admin / sales_manager — whose `User.list()` is
 * restricted by RLS to their own record — still get every rep for the
 * Lead Automation assignment dropdowns.
 */
export function useAllUsers() {
  return useQuery({
    queryKey: ['all-users-server'],
    queryFn: async () => {
      const res = await base44.functions.invoke('listAllUsers');
      return res?.data?.users || res?.users || [];
    },
    staleTime: 60_000,
  });
}