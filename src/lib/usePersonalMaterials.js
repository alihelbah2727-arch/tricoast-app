import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';

const num = (v) => parseFloat(v) || 0;

// The signed-in user's own material list, created from the AFS configurator's
// Material Title picker. RLS scopes rows to their owner, so this only ever
// returns the current user's materials — the shared Material catalog is never
// touched.
export function usePersonalMaterials() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ['personalMaterials', user?.email];

  const { data = [] } = useQuery({
    queryKey,
    queryFn: () => base44.entities.PersonalMaterial.filter({ user_email: user.email }),
    enabled: !!user?.email,
    staleTime: 60 * 1000,
  });

  // Saved in a catalog-compatible shape (same keys as a Material record) so the
  // picker can auto-fill SKU / description / unit price from it, plus a
  // `personal` marker so the dropdown can label it as the user's own entry.
  const personalMaterials = (data || []).map((m) => ({
    id: m.id,
    name: m.name,
    sku: m.sku || '',
    description: m.description || '',
    store: m.store || '',
    unit_price: num(m.unit_price),
    personal: true,
  }));

  // Saves a new material for the current user. Re-using an existing name (for
  // this user) updates that entry instead of adding a duplicate.
  const savePersonalMaterial = async ({ name, sku, unit_price }) => {
    const cleanName = String(name || '').trim();
    if (!cleanName || !user?.email) return null;
    const existing = (data || []).find(
      (m) => String(m.name || '').trim().toLowerCase() === cleanName.toLowerCase()
    );
    const payload = {
      user_email: user.email,
      name: cleanName,
      sku: String(sku || '').trim(),
      unit_price: num(unit_price),
    };
    const saved = existing
      ? await base44.entities.PersonalMaterial.update(existing.id, payload)
      : await base44.entities.PersonalMaterial.create(payload);
    queryClient.setQueryData(queryKey, (old = []) => {
      const list = Array.isArray(old) ? old : [];
      return existing ? list.map((m) => (m.id === saved.id ? saved : m)) : [saved, ...list];
    });
    return { ...saved, personal: true };
  };

  return { personalMaterials, savePersonalMaterial };
}