import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';

/**
 * The shared Finished-material options a user may pick on a quote.
 *
 * Only two kinds of shared rows are returned:
 *  - the general catalog marked `is_general` (the list that existed before reps
 *    started adding their own entries), and
 *  - rows the signed-in user created themselves.
 *
 * Materials added by other reps never surface here. The user's own
 * PersonalMaterial list is merged in by the caller.
 *
 * @param {string} renovationType - renovation type of the quote being edited;
 *   Tile Install quotes only see rows scoped to Tile Install and every other
 *   renovation type sees the unscoped rows.
 */
export function useMaterialCatalog(renovationType = '') {
  const { user } = useAuth();

  const { data: materials = [] } = useQuery({
    queryKey: ['materialCatalog', user?.id, renovationType],
    queryFn: () => base44.entities.Material.filter({
      $or: [{ is_general: true }, { created_by_id: user.id }],
    }),
    enabled: !!user?.id,
    staleTime: 60 * 1000,
  });

  const isTileInstallQuote = renovationType === 'Tile Install';

  return (materials || []).filter((m) => {
    if (m.material_type && m.material_type !== 'Finished') return false;
    if (isTileInstallQuote) return m.renovation_type === 'Tile Install';
    return !m.renovation_type || m.renovation_type !== 'Tile Install';
  });
}