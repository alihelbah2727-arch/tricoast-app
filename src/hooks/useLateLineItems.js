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
 *
 * A row the editor is already holding on screen is never appended, even when its
 * record id is not known yet. The builder's own save creates the line on the
 * server, the realtime subscription refetches the list while that save is still
 * in flight, and the freshly created record came back as a "late" row next to the
 * row the user had just added — the same line twice on screen. Matching on the
 * row's client identity (client_row_id / editor key) recognises it as the row the
 * editor already holds.
 */
export default function useLateLineItems({ isNew, ready, serverRows, loadedIds, screenRows = [], append }) {
  useEffect(() => {
    if (isNew || !ready) return;
    // Callers pass the Set itself (loadedLineIds.current.services/materials);
    // tolerate a ref too so either shape is safe.
    const idSet = loadedIds?.current ?? loadedIds;
    if (!idSet?.has) return;

    const onScreen = new Set();
    (screenRows || []).forEach((row) => {
      if (!row) return;
      if (row.id) onScreen.add(`id:${row.id}`);
      if (row.client_row_id) onScreen.add(`cid:${row.client_row_id}`);
      if (row._key != null) onScreen.add(`cid:${row._key}`);
    });
    const heldByEditor = (row) =>
      onScreen.has(`id:${row.id}`) || (row.client_row_id && onScreen.has(`cid:${row.client_row_id}`));

    const extra = (serverRows || []).filter((r) => r.id && !idSet.has(r.id) && !heldByEditor(r));
    if (!extra.length) return;
    extra.forEach((r) => idSet.add(r.id));
    append(extra);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverRows, screenRows, ready, isNew]);
}