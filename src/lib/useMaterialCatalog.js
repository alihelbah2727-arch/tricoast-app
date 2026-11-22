import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';

/**
 * The shared Finished-material options a user may pick on a quote.
 *
 * The catalog is the full shared list — the core rows plus every material any
 * rep has saved — so nothing that was picked before disappears from the
 * dropdown. Duplicates are removed by material name (one entry per name), so a
 * material saved many times still appears exactly once. The signed-in user's
 * own row wins, then the core (general) row, then the most complete entry.
 *
 * The user's own PersonalMaterial list is merged in by the caller.
 *
 * @param {string} renovationType - renovation type of the quote being edited;
 *   Tile Install quotes only see rows scoped to Tile Install and every other
 *   renovation type sees the unscoped rows.
 */

const normName = (name) => String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');

function rank(material, userId) {
  let score = 0;
  if (material.is_general) score += 10;
  if (userId && material.created_by_id === userId) score += 6;
  for (const field of ['sku', 'store', 'category', 'description', 'renovation_type']) {
    if (material[field]) score += 1;
  }
  if (Number(material.unit_price) > 0) score += 2;
  return score;
}

export function useMaterialCatalog(renovationType = '') {
  const { user } = useAuth();

  const { data: materials = [] } = useQuery({
    queryKey: ['materialCatalog', renovationType],
    queryFn: () => base44.entities.Material.filter({ material_type: 'Finished' }),
    enabled: !!user?.id,
    staleTime: 60 * 1000,
  });

  const isTileInstallQuote = renovationType === 'Tile Install';
  const userId = user?.id;

  return useMemo(() => {
    const byName = new Map();
    for (const material of materials || []) {
      const key = normName(material.name);
      if (!key) continue;
      if (material.material_type && material.material_type !== 'Finished') continue;
      if (isTileInstallQuote) {
        if (material.renovation_type !== 'Tile Install') continue;
      } else if (material.renovation_type === 'Tile Install') {
        continue;
      }
      const existing = byName.get(key);
      if (!existing || rank(material, userId) > rank(existing, userId)) {
        byName.set(key, material);
      }
    }
    return Array.from(byName.values()).sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''))
    );
  }, [materials, isTileInstallQuote, userId]);
}