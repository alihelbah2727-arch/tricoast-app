import { useEffect } from 'react';

/**
 * Quote Builder line lists are filled once, when the quote loads. Rows written to
 * the quote after that — a merge still copying its line items, the rough-materials
 * advisor, another session — were never shown, so the quote looked like it had
 * lost services/materials (and saving it kept them invisible).
 *
 * Appends any server row this editor has never loaded. A row it did load — even
 * one the user just deleted in this session — stays governed by the editor's own
 * state, so a delete is never undone by a background refetch.
 */
export default function useLateLineItems({ isNew, ready, serverRows, loadedIds, append }) {
  useEffect(() => {
    if (isNew || !ready) return;
    // Callers pass the Set itself (loadedLineIds.current.services/materials);
    // tolerate a ref too so either shape is safe.
    const idSet = loadedIds?.current ?? loadedIds;
    if (!idSet?.has) return;
    const extra = (serverRows || []).filter(r => r.id && !idSet.has(r.id));
    if (!extra.length) return;
    extra.forEach(r => idSet.add(r.id));
    append(extra);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverRows, ready, isNew]);
}