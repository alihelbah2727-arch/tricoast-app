import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';

const isReal = (m) => m && !m._afs;

/**
 * Persistence + ETA-reason flow for purchasing setting a material's Source
 * (Stock / Online) and its Online fields (ETA, order date, order status).
 * Mirrors the Quote Builder rule: changing an existing ETA — or adding one to a
 * saved item — requires a reason, which also triggers the scheduling ETA alert.
 */
export default function useMaterialSourceUpdates(quoteId, materials) {
  const queryClient = useQueryClient();
  const [etaChange, setEtaChange] = useState(null); // { ids, newEta, oldEta, materialName }

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['materialLines', quoteId] });
    queryClient.invalidateQueries({ queryKey: ['scheduling-online-material-line-items'] });
    queryClient.invalidateQueries({ queryKey: ['scheduling-material-line-items'] });
  };
  const byId = (id) => materials.find((m) => m.id === id);

  const save = async (ids, patch) => {
    const targets = ids.filter((id) => isReal(byId(id)));
    if (targets.length === 0) return;
    await Promise.all(targets.map((id) => base44.entities.MaterialLineItem.update(id, patch)));
    refresh();
  };

  // Source: Stock / Online / N/A. Leaving Online clears all Online-only fields.
  const setSource = async (ids, source) => {
    try {
      const patch = source === 'Online'
        ? { source }
        : { source, eta: '', online_order_date: null, online_order_status: 'N/A' };
      await save(ids, patch);
      toast.success(`Source set to ${source}`);
    } catch {
      toast.error('Failed to update source');
    }
  };

  const setOrderStatus = async (ids, online_order_status) => {
    try { await save(ids, { online_order_status }); }
    catch { toast.error('Failed to update order status'); }
  };

  const setOrderDate = async (ids, online_order_date) => {
    try { await save(ids, { online_order_date: online_order_date || null }); }
    catch { toast.error('Failed to update order date'); }
  };

  // Purchasing confirms an online material physically arrived on site.
  const setReceived = async (ids) => {
    try {
      await save(ids, { received_on_site: true });
      toast.success('Material marked as received');
    } catch {
      toast.error('Failed to mark material as received');
    }
  };

  // ETA: needs a reason if an ETA already exists on any target, or the item is saved
  // and gaining its first ETA (matches Quote Builder behaviour).
  const requestEta = async (ids, newEta) => {
    const targets = ids.map(byId).filter(isReal);
    if (targets.length === 0) return;
    if (!newEta) {
      try { await save(ids, { eta: '' }); } catch { toast.error('Failed to clear ETA'); }
      return;
    }
    const needsReason = targets.some((m) => m.eta && m.eta !== newEta);
    if (needsReason) {
      const first = targets.find((m) => m.eta && m.eta !== newEta);
      setEtaChange({
        ids: targets.map((m) => m.id),
        newEta,
        oldEta: first.eta,
        materialName: targets.length > 1 ? `${targets.length} materials` : first.material,
      });
      return;
    }
    try { await save(ids, { eta: newEta }); } catch { toast.error('Failed to update ETA'); }
  };

  const confirmEta = async ({ reason }) => {
    if (!etaChange) return;
    try {
      await save(etaChange.ids, { eta: etaChange.newEta, eta_change_reason: reason, reason });
    } catch {
      toast.error('Failed to update ETA');
    }
    setEtaChange(null);
  };

  return { setSource, setOrderStatus, setOrderDate, setReceived, requestEta, etaChange, setEtaChange, confirmEta };
}