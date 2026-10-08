import { useState, useEffect, useRef, useCallback } from 'react';
import { base44 } from '@/api/base44Client';

// Autosaves the AFS configurator's editable state to the current user's own
// AfsConfiguratorDraft record (one per parent quote). Server-side + per-user,
// so unfinished edits survive a refresh, device switch, or leaving/reopening
// the configurator — and no one else sees your draft.
//
// Status: 'idle' | 'saving' | 'saved' | 'error'
export function useAfsDraft(quoteId, addonId) {
  const [status, setStatus] = useState('idle');
  const [draftRecord, setDraftRecord] = useState(null);
  const [loadedDraft, setLoadedDraft] = useState(null);
  const timerRef = useRef(null);
  const skipNextSaveRef = useRef(false);
  // Ref mirror of draftRecord so saveState's identity stays stable (it does
  // not depend on draftRecord). Without this, every successful create/update
  // returns a new record object → draftRecord changes → saveState is
  // recreated → the autosave effect re-fires → another save → infinite loop.
  const draftRecordRef = useRef(null);

  // Keep the ref in sync with the state.
  useEffect(() => { draftRecordRef.current = draftRecord; }, [draftRecord]);

  // Load the draft record for this parent quote. Re-runs when addonId resolves
  // (existingAfsAddOn may load after the first render) so an update-mode draft
  // is matched against the correct add-on id instead of a stale null.
  useEffect(() => {
    let cancelled = false;
    if (!quoteId || quoteId === 'new') return;
    (async () => {
      try {
        const existing = await base44.entities.AfsConfiguratorDraft.filter({ parent_quote_id: quoteId });
        if (cancelled) return;
        const rec = existing && existing[0];
        if (rec) {
          setDraftRecord(rec);
          draftRecordRef.current = rec;
          if (rec.draft_state) {
            try {
              const parsed = JSON.parse(rec.draft_state);
              if (parsed && parsed.addonId === (addonId || null)) {
                setLoadedDraft(parsed);
              }
            } catch (e) { /* corrupt — ignore */ }
          }
        }
      } catch (e) { /* ignore — load failures are non-fatal */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteId, addonId]);

  const clearDraft = useCallback(async () => {
    const rec = draftRecordRef.current;
    if (!rec) return;
    try {
      await base44.entities.AfsConfiguratorDraft.delete(rec.id);
    } catch (e) { /* ignore */ }
    setDraftRecord(null);
    draftRecordRef.current = null;
    setLoadedDraft(null);
  }, []);

  // Debounced autosave. Call saveState(state) whenever the configurator's
  // editable state changes. state = { rows, svc, removed, removedSvc, pricingVisible }.
  // Identity is stable across draft-record changes (uses a ref), so the
  // autosave effect only re-fires on actual state edits — no save loop.
  const saveState = useCallback((state) => {
    if (!quoteId || quoteId === 'new') return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    setStatus('saving');
    timerRef.current = setTimeout(async () => {
      try {
        const payload = {
          parent_quote_id: quoteId,
          addon_id: addonId || null,
          draft_state: JSON.stringify({ ...state, addonId: addonId || null }),
        };
        let rec = draftRecordRef.current;
        if (rec) {
          rec = await base44.entities.AfsConfiguratorDraft.update(rec.id, payload);
        } else {
          rec = await base44.entities.AfsConfiguratorDraft.create(payload);
        }
        draftRecordRef.current = rec;
        setDraftRecord(rec);
        setStatus('saved');
      } catch (e) {
        setStatus('error');
      }
    }, 1200);
  }, [quoteId, addonId]);

  // Mark the next save call to skip (used right after loading a draft so the
  // restored state doesn't immediately re-trigger a save).
  const skipNextSave = useCallback(() => {
    skipNextSaveRef.current = true;
  }, []);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  return { status, loadedDraft, saveState, clearDraft, skipNextSave };
}