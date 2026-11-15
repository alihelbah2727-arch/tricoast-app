import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { effectiveRenoType } from '@/lib/quoteUtils';
import { catalogKeys, existingCatalogKeys } from '@/lib/catalogMatching';

/**
 * Renovation-type guard for the lines already on a quote.
 *
 * Every catalog line carries the catalog service number it came from, so the
 * services behind those numbers can be looked up in one bounded server query.
 * When a line's service exists in the catalog but never under the quote's
 * renovation type, the line is flagged: the builder shows it as needing review
 * and the save is held until the user removes it or knowingly keeps it.
 *
 * Child/add-on quote types (AFS add-ons, merged quotes, sold quotes) are exempt —
 * they legitimately carry lines from the parent job.
 */
export default function useRenovationCatalog({ serviceItems = [], setServiceItems, quote = {}, isSold = false, sectionRef = null }) {
  const [acknowledged, setAcknowledged] = useState(false);

  const serviceNumbers = useMemo(
    () =>
      [
        ...new Set(
          serviceItems
            .map((line) => (line?.service_number ? String(line.service_number).trim() : ''))
            .filter(Boolean),
        ),
      ].slice(0, 200),
    [serviceItems],
  );

  const scope = quote.renovation_type ? effectiveRenoType(quote.renovation_type) : '';
  const enabled =
    !!scope
    && quote.renovation_type !== 'AFS Add-on'
    && !quote.parent_quote_id
    && !(quote.merged_from_quote_ids || []).length
    && serviceNumbers.length > 0
    && !isSold;

  const { data: catalogRows = [] } = useQuery({
    queryKey: ['catalogRenoCompat', scope, serviceNumbers.join('|')],
    enabled,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const page = await base44.entities.Services.filter(
        { service_number: { $in: serviceNumbers } },
        { limit: Math.min(serviceNumbers.length * 6, 500), fields: ['id', 'service_number', 'renovation_type'] },
      );
      return page.items || [];
    },
  });

  const incompatibleLines = useMemo(() => {
    if (!enabled) return [];
    const byNumber = new Map();
    catalogRows.forEach((row) => {
      const number = row.service_number ? String(row.service_number).trim() : '';
      if (!number) return;
      if (!byNumber.has(number)) byNumber.set(number, new Set());
      byNumber.get(number).add(row.renovation_type || '');
    });
    const fits = (reno) => !reno || reno === 'All' || reno === scope;
    return serviceItems.filter((line) => {
      const number = line?.service_number ? String(line.service_number).trim() : '';
      const types = number ? byNumber.get(number) : null;
      if (!types) return false;
      return ![...types].some(fits);
    });
  }, [enabled, catalogRows, serviceItems, scope]);

  // Changing the renovation type re-opens the question for the new type.
  useEffect(() => { setAcknowledged(false); }, [quote.renovation_type]);

  /**
   * Applies a catalog panel result: new lines are appended, duplicate selections
   * increase the quantity of the line already on the quote. Nothing is written
   * here — the quote's normal save persists these rows.
   */
  const addFromCatalog = useCallback(
    ({ newLines = [], increments = [] } = {}) => {
      if (newLines.length === 0 && increments.length === 0) return;
      setServiceItems((prev) => {
        const incrementsByKey = new Map(increments.map((item) => [String(item.key), item.quantity]));
        let next = prev.map((line) => {
          const add = incrementsByKey.get(String(line._key ?? line.id ?? ''));
          if (!add) return line;
          const quantity = (line.quantity || 0) + add;
          return { ...line, quantity, total_price: quantity * (line.unit_price || 0) };
        });
        if (newLines.length > 0) {
          // Last line of defence: a service the quote already carries is never
          // appended again, however stale the panel's snapshot was.
          const seen = existingCatalogKeys(next);
          const additions = newLines.filter((line) => {
            const keys = catalogKeys(line);
            if (keys.some((key) => seen.has(key))) return false;
            keys.forEach((key) => seen.add(key));
            return true;
          });
          const stamp = Date.now();
          // On a multi-renovation quote the line joins the section being edited.
          const sectionId = sectionRef?.current || undefined;
          next = [...next, ...additions.map((line, index) => ({ ...line, _key: `catalog-${stamp}-${index}`, ...(sectionId ? { section_id: sectionId } : {}) }))];
        }
        return next;
      });
    },
    [setServiceItems],
  );

  const removeIncompatible = useCallback(
    (lines = []) => {
      const keys = new Set(lines.map((line) => String(line?._key ?? line?.id ?? '')));
      if (keys.size === 0) return;
      setServiceItems((prev) => prev.filter((line) => !keys.has(String(line?._key ?? line?.id ?? ''))));
      setAcknowledged(false);
    },
    [setServiceItems],
  );

  const blocked = incompatibleLines.length > 0 && !acknowledged;
  const incompatBlockMessage = blocked
    ? `${incompatibleLines.length} service line${incompatibleLines.length === 1 ? '' : 's'} do not match the ${quote.renovation_type} renovation type. Review them in Service Items.`
    : '';

  return {
    incompatibleLines,
    acknowledged,
    incompatBlockMessage,
    addFromCatalog,
    removeIncompatible,
    acknowledge: () => setAcknowledged(true),
    bannerProps: {
      lines: incompatibleLines,
      renovationType: quote.renovation_type,
      acknowledged,
      onRemove: () => removeIncompatible(incompatibleLines),
      onAcknowledge: () => setAcknowledged(true),
    },
  };
}