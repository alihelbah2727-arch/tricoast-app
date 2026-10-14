// Per-job material health used by the Scheduling Hub "Materials Pulse" strip.
// Only Online lines are tracked here (they are the ones with ETAs / delivery status).
const todayStr = () => new Date().toISOString().slice(0, 10);

export function getMaterialPulse(materials = []) {
  const online = materials.filter(m => m.source === 'Online' && !m.is_optional);
  const today = todayStr();
  const isDelivered = (m) => m.online_order_status === 'Delivered' || m.received_on_site === true;
  const open = online.filter(m => !isDelivered(m));
  return {
    total: online.length,
    missingEta: open.filter(m => !m.eta).length,
    awaiting: open.filter(m => m.eta && String(m.eta).slice(0, 10) >= today).length,
    overdue: open.filter(m => m.eta && String(m.eta).slice(0, 10) < today).length,
    allDelivered: online.length > 0 && open.length === 0,
  };
}

// Predicates keyed by the metric id used for filtering the job tree.
export const MATERIAL_PULSE_FILTERS = {
  mat_missing_eta: (p) => p.missingEta > 0,
  mat_awaiting: (p) => p.awaiting > 0,
  mat_overdue: (p) => p.overdue > 0,
  mat_delivered: (p) => p.allDelivered,
};