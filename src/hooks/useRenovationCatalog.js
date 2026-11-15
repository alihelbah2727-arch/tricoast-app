import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { catalogKeys, existingCatalogKeys } from '@/lib/catalogMatching';
import { sectionOf } from '@/lib/quoteSections';
import { incompatibleServiceLines, groupByRenovationType } from '@/lib/renovationCompat';

/**
 * Renovation-type guard for the lines already on a quote.
 *
 * Every catalog line carries the catalog service number it came from, so the
 * services behind those numbers can be looked up in one bounded server query.
 * When a line's service exists in the catalog but never under the quote's
 * renovation type, the line is flagged: the builder shows it as needing review
 * and the save is held until the user removes it or knowingly keeps it.
 *
 * Each line is judged against the renovation type of the SECTION it belongs to, not
 * the quote's own type, so a second renovation on the same quote (e.g. a 4 Piece
 * Bathroom section on a 3PC Bathroom quote) is never flagged for its own lines.
 *
 * Child/add-on quote types (AFS add-ons, merged quotes, sold quotes) are exempt —
 * they legitimately carry lines from the parent job.
 */
export default function useRenovationCatalog({ serviceItems = [], setServiceItems, quote = {}, isSold = false, sections = [] }) {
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

  // The renovation types in play, from every section (each line follows its own).
  const scopesKey = useMemo(
    () => (Array.isArray(sections) ? sections : [])
      .map((s) => s.renovation_type || quote.renovation_type || '')
      .filter(Boolean)
      .sort()
      .join('|'),
    [sections, quote.renovation_type],
  );

  const enabled =
    !!scopesKey
    && quote.renovation_type !== 'AFS Add-on'
    && !quote.parent_quote_id
    && !(quote.merged_from_quote_ids || []).length
    && serviceNumbers.length > 0
    && !isSold;

  const { data: catalogRows = [] } = useQuery({
    queryKey: ['catalogRenoCompat', serviceNumbers.join('|')],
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

  const incompatibleLines = useMemo(
    () => (enabled ? incompatibleServiceLines({ serviceItems, sections, quote, catalogRows }) : []),
    [enabled, catalogRows, serviceItems, sections, quote.renovation_type],
  );

  // Lines that need review, grouped by the section renovation type they miss.
  const groups = useMemo(
    () => groupByRenovationType(incompatibleLines, sections, quote),
    [incompatibleLines, sections, quote.renovation_type],
  );

  // Changing a section's renovation type (or the quote's own) re-opens the question.
  useEffect(() => { setAcknowledged(false); }, [quote.renovation_type, scopesKey]);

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
          // Last line of defence: a service the SECTION already carries is never
          // appended again, however stale the panel's snapshot was. Another
          // section may legitimately carry the same service.
          const target = newLines.find((line) => line?.section_id)?.section_id;
          const seen = existingCatalogKeys(
            target ? next.filter((row) => sectionOf(row) === String(target)) : next,
          );
          const additions = newLines.filter((line) => {
            const keys = catalogKeys(line);
            if (keys.some((key) => seen.has(key))) return false;
            keys.forEach((key) => seen.add(key));
            return true;
          });
          const stamp = Date.now();
          next = [...next, ...additions.map((line, index) => ({ ...line, _key: `catalog-${stamp}-${index}` }))];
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
    ? `${groups
      .map((g) => `${g.lines.length} service line${g.lines.length === 1 ? ' does' : 's do'} not match the ${g.renovationType} renovation type`)
      .join(', and ')}. Review them in Service Items.`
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
      groups,
      renovationType: quote.renovation_type,
      acknowledged,
      onRemove: () => removeIncompatible(incompatibleLines),
      onAcknowledge: () => setAcknowledged(true),
    },
  };
}