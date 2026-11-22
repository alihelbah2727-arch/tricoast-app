import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';

// Stable identity key for a catalog row or a saved service line item. Prefers
// the catalog service number (most stable across reno types / regions); falls
// back to a composite of line item + renovation type + region when there is no
// service number.
export function serviceKeyFor(row) {
  const sn = String(row?.service_number || '').trim();
  if (sn) return `sn:${sn}`;
  const li = String(row?.line_item || row?.line_item_name || row?.name || '').trim().toLowerCase();
  const rt = String(row?.renovation_type || '').trim();
  const rg = String(row?.region || '').trim();
  return `li:${li}|${rt}|${rg}`;
}

// Returns a plain object { [service_key]: description } of the current user's
// personal description preferences. RLS on the entity restricts reads to the
// owner, so this only ever returns the signed-in user's own preferences.
export function useServiceDescriptionPreferences() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  // Scope the read to the signed-in user's own preferences. RLS already
  // restricts non-admins to their own rows, but admins are allowed to read
  // every user's preferences — without this filter an admin would receive all
  // 300+ rows and the map below would overwrite duplicates by service_key,
  // surfacing another user's edited wording as the admin's "personal" default.
  const { data = [] } = useQuery({
    queryKey: ['serviceDescriptionPreferences', user?.email],
    queryFn: () => base44.entities.ServiceDescriptionPreference.filter({ user_email: user.email }),
    enabled: !!user?.email,
    staleTime: 60 * 1000,
  });
  // Stable identity between fetches so consumers (e.g. the memoized service
  // editor) don't re-render on every parent render just because the map is new.
  const preferences = useMemo(() => {
    const map = {};
    (data || []).forEach((p) => {
      if (p.service_key) map[p.service_key] = p.description || '';
    });
    return map;
  }, [data]);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['serviceDescriptionPreferences'] });
  return { preferences, refresh };
}