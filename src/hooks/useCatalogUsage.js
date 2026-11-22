import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import {
  CATALOG_FIELDS,
  catalogKey,
  dedupeCatalogRows,
  isCompatibleRenovation,
  renovationScope,
} from '@/lib/catalogMatching';

const RECENT_LIMIT = 20;

/**
 * Personal catalog favorites and recently used items, stored per user in
 * CatalogItemUsage (row-level security keeps every row private to its owner).
 * The stored rows are only pointers — each tab re-reads the live catalog rows so
 * prices are current and any item that no longer belongs to the quote's
 * renovation type or region simply drops out.
 */
export function useCatalogUsage({ userEmail, renovationType, region, enabled = true }) {
  const scope = renovationScope(renovationType);
  const queryClient = useQueryClient();

  const usageQuery = useQuery({
    queryKey: ['catalogUsage', userEmail],
    enabled: enabled && !!userEmail,
    staleTime: 60 * 1000,
    queryFn: async () => {
      const page = await base44.entities.CatalogItemUsage.filter(
        { user_email: userEmail },
        { limit: 500, sort: '-last_used_at' },
      );
      return page.items || [];
    },
  });

  const usage = usageQuery.data || [];

  const favoriteIds = useMemo(
    () => usage.filter((row) => row.is_favorite && row.service_id).map((row) => row.service_id),
    [usage],
  );
  const recentRefs = useMemo(
    () =>
      usage
        .filter((row) => row.last_used_at && row.service_id)
        .sort((a, b) => String(b.last_used_at).localeCompare(String(a.last_used_at)))
        .slice(0, RECENT_LIMIT),
    [usage],
  );
  const recentIds = useMemo(() => recentRefs.map((row) => row.service_id), [recentRefs]);

  const liveRows = (ids) =>
    base44.entities.Services
      .filter(
        {
          id: { $in: ids },
          ...(scope ? { renovation_type: { $in: [scope, 'All', '', null] } } : {}),
        },
        { limit: Math.max(ids.length, 1), fields: CATALOG_FIELDS },
      )
      .then((page) => page.items || []);

  const favoritesQuery = useQuery({
    queryKey: ['catalogFavorites', userEmail, scope, region || '', favoriteIds.join(',')],
    enabled: enabled && !!scope && favoriteIds.length > 0,
    staleTime: 5 * 60 * 1000,
    queryFn: () => liveRows(favoriteIds),
  });

  const recentQuery = useQuery({
    queryKey: ['catalogRecent', userEmail, scope, region || '', recentIds.join(',')],
    enabled: enabled && !!scope && recentIds.length > 0,
    staleTime: 5 * 60 * 1000,
    queryFn: () => liveRows(recentIds),
  });

  const favorites = useMemo(
    () =>
      dedupeCatalogRows(favoritesQuery.data || [], region)
        .filter((row) => isCompatibleRenovation(row.renovation_type, renovationType))
        .sort((a, b) => String(a.line_item || '').localeCompare(String(b.line_item || ''))),
    [favoritesQuery.data, region, renovationType],
  );

  const recent = useMemo(() => {
    const order = new Map(recentIds.map((id, index) => [id, index]));
    return [...(recentQuery.data || [])]
      .filter((row) => isCompatibleRenovation(row.renovation_type, renovationType))
      .sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
  }, [recentQuery.data, recentIds, renovationType]);

  const favoriteKeys = useMemo(
    () => new Set((favoritesQuery.data || []).filter((row) => row.is_favorite !== false).map((row) => catalogKey(row))),
    [favoritesQuery.data],
  );

  const usageByService = useMemo(() => {
    const map = new Map();
    usage.forEach((row) => { if (row.service_id) map.set(row.service_id, row); });
    return map;
  }, [usage]);

  const isFavorite = (service) => !!(service?.id && usageByService.get(service.id)?.is_favorite);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['catalogUsage', userEmail] });

  const toggleFavorite = async (service) => {
    if (!userEmail || !service?.id) return;
    const existing = usageByService.get(service.id);
    if (existing) {
      await base44.entities.CatalogItemUsage.update(existing.id, { is_favorite: !existing.is_favorite });
    } else {
      await base44.entities.CatalogItemUsage.create({
        user_email: userEmail,
        service_id: service.id,
        service_number: service.service_number ? String(service.service_number) : '',
        line_item: service.line_item || '',
        renovation_type: service.renovation_type || '',
        is_favorite: true,
        use_count: 0,
      });
    }
    await refresh();
  };

  /** Remembers that these items were just added, for the Recently Used tab. */
  const recordUsage = async (services = []) => {
    if (!userEmail || services.length === 0) return;
    const now = new Date().toISOString();
    const updates = [];
    const creates = [];
    services.forEach((service) => {
      if (!service?.id) return;
      const existing = usageByService.get(service.id);
      if (existing) {
        updates.push({
          id: existing.id,
          last_used_at: now,
          use_count: (existing.use_count || 0) + 1,
          service_number: service.service_number ? String(service.service_number) : existing.service_number || '',
          line_item: service.line_item || existing.line_item || '',
          renovation_type: service.renovation_type || existing.renovation_type || '',
        });
      } else {
        creates.push({
          user_email: userEmail,
          service_id: service.id,
          service_number: service.service_number ? String(service.service_number) : '',
          line_item: service.line_item || '',
          renovation_type: service.renovation_type || '',
          is_favorite: false,
          last_used_at: now,
          use_count: 1,
        });
      }
    });
    if (updates.length) await base44.entities.CatalogItemUsage.bulkUpdate(updates);
    if (creates.length) await base44.entities.CatalogItemUsage.bulkCreate(creates);
    await refresh();
  };

  return {
    favorites,
    recent,
    favoriteKeys,
    isFavorite,
    toggleFavorite,
    recordUsage,
    isLoading: usageQuery.isLoading || favoritesQuery.isLoading || recentQuery.isLoading,
  };
}