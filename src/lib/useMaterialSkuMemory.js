import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';

const CACHE_KEY = ['materialSkuMemory'];

const normalize = (name) => (name || '').trim().toLowerCase();

// "Customer Supplied" is a marker, not a real SKU, so it is never remembered.
const isRealSku = (sku) =>
  typeof sku === 'string' && sku.trim() !== '' && sku.trim() !== 'Customer Supplied';

/**
 * Remembers the SKU a rep enters for a material, so the same material
 * auto-populates that SKU on future material lines.
 */
export default function useMaterialSkuMemory() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const { data: memory = [] } = useQuery({
    queryKey: CACHE_KEY,
    queryFn: () => base44.entities.MaterialSkuMemory.list('-updated_date', 500),
    staleTime: 5 * 60 * 1000,
  });

  const getSku = useCallback((materialName) => {
    const key = normalize(materialName);
    if (!key) return '';
    const hit = memory.find(m => normalize(m.material_name) === key);
    return isRealSku(hit?.sku) ? hit.sku.trim() : '';
  }, [memory]);

  const rememberSku = useCallback((materialName, sku) => {
    const name = (materialName || '').trim();
    if (!name || !isRealSku(sku)) return;
    const value = sku.trim();
    const key = normalize(name);
    const existing = memory.find(m => normalize(m.material_name) === key);

    if (existing) {
      if ((existing.sku || '').trim() === value) return;
      return base44.entities.MaterialSkuMemory.update(existing.id, {
        sku: value,
        material_name: name,
        updated_by_email: user?.email || '',
      }).then(() => {
        queryClient.setQueryData(CACHE_KEY, (old = []) =>
          old.map(m => (m.id === existing.id ? { ...m, sku: value, material_name: name } : m)));
      });
    }

    return base44.entities.MaterialSkuMemory.create({
      material_name: name,
      sku: value,
      updated_by_email: user?.email || '',
    }).then((created) => {
      queryClient.setQueryData(CACHE_KEY, (old = []) => [created, ...old]);
    });
  }, [memory, queryClient, user?.email]);

  return { getSku, rememberSku };
}