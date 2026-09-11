import { useMemo } from 'react';
import { useAuth } from '@/lib/AuthContext';

/**
 * Returns the managed regions for the current user when they are a sales manager.
 *
 * Source of truth: the comma-separated `region` field on the User table (the same
 * field the home Dashboard uses). A sales manager's `region` holds one or more
 * regions they manage (e.g. "Ontario, British Columbia"). Reps and other roles
 * return an empty array, which means "no region scoping — show everything the
 * role's RLS already permits".
 *
 * Components use this to scope lists to the manager's regions:
 *   const regions = useManagerRegions();
 *   const scoped = regions.length ? items.filter(i => regions.includes(i.region)) : items;
 */
export function useManagerRegions() {
  const { user } = useAuth();
  return useMemo(() => {
    if (!user || user.role !== 'sales_manager' || !user.region) return [];
    return String(user.region).split(',').map(r => r.trim()).filter(Boolean);
  }, [user]);
}

export default useManagerRegions;